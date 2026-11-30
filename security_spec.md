# VAULT Security Specification (Firestore Rules)

## 1. Data Invariants
1. All paths not explicitly matched are denied by a top-level default-deny catch-all rule (`match /{document=**} { allow read, write: if false; }`).
2. `users/{userId}` documents contain user PII (`displayName`, `email`) and may ONLY be read (`get`) or created/updated by the exact authenticated owner (`request.auth.uid == userId`). Blanket `list` queries on `/users` are strictly denied.
3. Document IDs (`userId`) must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
4. Incoming payloads must contain exact required keys (`uid`, `displayName`, `email`, `createdAt`) and reject any unexpected/shadow keys.
5. `uid` and `createdAt` are immutable after creation, and `createdAt` must equal `request.time`.

## 2. Dirty Dozen Adversarial Payloads
1. Unauthenticated read of `/users/userA` -> `PERMISSION_DENIED`
2. Authenticated `userB` attempting `get` on `/users/userA` -> `PERMISSION_DENIED`
3. Authenticated user attempting `list` on `/users` collection -> `PERMISSION_DENIED`
4. Authenticated `userA` attempting `create` with spoofed `uid: "userB"` -> `PERMISSION_DENIED`
5. Authenticated `userA` attempting `create` with shadow field `isAdmin: true` -> `PERMISSION_DENIED`
6. Authenticated `userA` attempting `create` with oversized `displayName` (>100 chars) -> `PERMISSION_DENIED`
7. Authenticated `userA` attempting `create` with backdated `createdAt != request.time` -> `PERMISSION_DENIED`
8. Authenticated `userA` attempting `update` changing immutable `uid` -> `PERMISSION_DENIED`
9. Authenticated `userA` attempting `update` changing immutable `createdAt` -> `PERMISSION_DENIED`
10. Authenticated `userA` attempting `update` injecting ghost field `role: "admin"` -> `PERMISSION_DENIED`
11. Authenticated `userA` attempting `delete` on `/users/userA` -> `PERMISSION_DENIED`
12. Any user attempting `read` or `write` on arbitrary collection `/secrets/doc1` -> `PERMISSION_DENIED`
13. Authenticated `userB` attempting `list` or `create` on `/users/userA/operations` -> `PERMISSION_DENIED`
14. Authenticated `userA` attempting `create` on `/users/userA/operations/op1` with `ownerId: "userB"`, invalid `type`, oversized `filename`, or shadow key -> `PERMISSION_DENIED`
15. Authenticated `userA` attempting `update` on `/users/userA/operations/op1` -> `PERMISSION_DENIED` (immutable audit log)
