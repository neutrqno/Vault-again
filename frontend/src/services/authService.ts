import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from "firebase/auth";
import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from "./firebase";

export interface AuthUser {
  uid: string;
  email: string;
  displayName: string;
}

export class AuthActionError extends Error {
  code: string;

  constructor(message: string, code = "auth/error") {
    super(message);
    this.code = code;
  }
}

function mapFirebaseUser(user: User): AuthUser {
  return {
    uid: user.uid,
    email: user.email ?? "",
    displayName:
      user.displayName?.trim() ||
      (user.email ? user.email.split("@")[0] : "Operator"),
  };
}

function getFirebaseErrorCode(err: unknown): string {
  return typeof err === "object" && err !== null && "code" in err
    ? String((err as { code: unknown }).code)
    : "";
}

function mapAuthErrorMessage(
  err: unknown,
  context: "login" | "register" | "reset" | "google"
): { message: string; code: string } {
  const code = getFirebaseErrorCode(err);

  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return {
        code,
        message: "Invalid credentials. Please check your email and password, or create an account.",
      };
    case "auth/invalid-email":
      return { code, message: "Please enter a valid email address." };
    case "auth/email-already-in-use":
      return { code, message: "An account with this email already exists." };
    case "auth/weak-password":
      return { code, message: "Password must be at least 8 characters long." };
    case "auth/too-many-requests":
      return { code, message: "Too many attempts. Please wait a moment and try again." };
    case "auth/operation-not-allowed":
      return {
        code,
        message:
          "Email/Password sign-in is disabled in Firebase Console. Enable it under Authentication → Sign-in method → Email/Password, or use Continue with Google.",
      };
    case "auth/popup-closed-by-user":
      return { code, message: "Google sign-in popup was closed before completing." };
    case "auth/popup-blocked":
      return { code, message: "Browser blocked the Google sign-in popup. Please allow popups for this site." };
    case "auth/unauthorized-domain":
      return {
        code,
        message:
          "This app domain is not yet listed under Firebase Authentication → Settings → Authorized domains.",
      };
    case "auth/network-request-failed":
      return {
        code,
        message: "Network error while contacting authentication service. Check your connection.",
      };
    default:
      if (context === "login") {
        return { code: code || "auth/invalid-credential", message: "Invalid credentials. Please try again." };
      }
      if (err instanceof Error && err.message) {
        return { code: code || "auth/error", message: err.message };
      }
      return { code: code || "auth/error", message: "Authentication failed. Please try again." };
  }
}

async function ensureUserProfileDoc(user: User, fallbackName?: string): Promise<void> {
  const userPath = `users/${user.uid}`;
  const ref = doc(db, "users", user.uid);
  const displayName = (
    fallbackName?.trim() ||
    user.displayName?.trim() ||
    user.email?.split("@")[0] ||
    "Operator"
  ).slice(0, 100);
  const email = (user.email ?? "").slice(0, 254);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        email,
        createdAt: serverTimestamp(),
      });
    }
  } catch (fsErr) {
    handleFirestoreError(fsErr, OperationType.WRITE, userPath);
  }
}

export async function login(
  email: string,
  password: string,
  rememberDevice = true
): Promise<AuthUser> {
  let user: User;
  try {
    await setPersistence(
      auth,
      rememberDevice ? browserLocalPersistence : browserSessionPersistence
    );
    const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
    user = credential.user;
  } catch (err) {
    const mapped = mapAuthErrorMessage(err, "login");
    throw new AuthActionError(mapped.message, mapped.code);
  }
  await ensureUserProfileDoc(user);
  return mapFirebaseUser(user);
}

export async function loginWithGoogle(rememberDevice = true): Promise<AuthUser> {
  let user: User;
  try {
    await setPersistence(
      auth,
      rememberDevice ? browserLocalPersistence : browserSessionPersistence
    );
    const provider = new GoogleAuthProvider();
    const credential = await signInWithPopup(auth, provider);
    user = credential.user;
  } catch (err) {
    const mapped = mapAuthErrorMessage(err, "google");
    throw new AuthActionError(mapped.message, mapped.code);
  }
  await ensureUserProfileDoc(user);
  return mapFirebaseUser(user);
}

export async function register(
  fullName: string,
  email: string,
  password: string
): Promise<AuthUser> {
  const cleanName = fullName.trim().slice(0, 100);
  let user: User;
  try {
    await setPersistence(auth, browserLocalPersistence);
    const credential = await createUserWithEmailAndPassword(
      auth,
      email.trim(),
      password
    );
    if (cleanName) {
      await updateProfile(credential.user, { displayName: cleanName });
    }
    user = credential.user;
  } catch (err) {
    const mapped = mapAuthErrorMessage(err, "register");
    throw new AuthActionError(mapped.message, mapped.code);
  }
  await ensureUserProfileDoc(user, cleanName);
  return {
    uid: user.uid,
    email: user.email ?? email.trim(),
    displayName: cleanName || email.trim().split("@")[0] || "Operator",
  };
}

export async function sendPasswordReset(email: string): Promise<void> {
  try {
    await sendPasswordResetEmail(auth, email.trim());
  } catch (err) {
    const mapped = mapAuthErrorMessage(err, "reset");
    throw new AuthActionError(mapped.message, mapped.code);
  }
}

export async function logout(): Promise<void> {
  await signOut(auth);
}

export function getCurrentUser(): AuthUser | null {
  return auth.currentUser ? mapFirebaseUser(auth.currentUser) : null;
}

export async function ensureCurrentUserDoc(): Promise<void> {
  if (auth.currentUser) {
    await ensureUserProfileDoc(auth.currentUser);
  }
}

export function subscribeToAuthState(
  callback: (user: AuthUser | null) => void
): () => void {
  return onAuthStateChanged(auth, (firebaseUser) => {
    callback(firebaseUser ? mapFirebaseUser(firebaseUser) : null);
  });
}
