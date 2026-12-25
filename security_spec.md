# Security Specification — Central 190 (Admin Master, Mandatory State Skins & Real-Time Chat)

## 1. Data Invariants
1. **Private Player Saves (`/saves/{userId}`)**: Owned strictly by `userId == request.auth.uid`.
2. **Global Master Settings (`/masterSettings/global`) & State Skins (`/stateSkins/{stateCode}`)**: Writable strictly by verified Admin Master (`wesleiwilliamemprego@gmail.com` with `email_verified == true`). Zero PII.
3. **Immutable Admin Audit Logs (`/adminLogs/{logId}`)**: Readable and creatable strictly by Admin Master; `update` and `delete` permanently denied.
4. **Chat Profiles (`/chatProfiles/{userId}`)**: Writable strictly by `isOwner(userId)` (`isVerified()`). Contains zero PII (only displayName, city, citySlug, state, skin badge, online flag). Acts as server-side source of truth for the player's city and state room access.
5. **Chat Messages (`/chatRooms/{roomId}/messages/{messageId}`)**:
   - Players may ONLY read (`get`, `list`) and `create` messages in `general`, `state_<theirState>`, or `city_<theirCitySlug>_<theirState>` derived from `/chatProfiles/$(request.auth.uid)`. Admin Master can access and moderate all rooms.
   - Messages are strictly text-only (`1..500` chars), `deleted == false` on create, `createdAt == request.time`, and blocked if the sender has an active entry in `/chatMutes/$(request.auth.uid)`.
   - Only Admin Master may soft-delete (`update` `deleted`) or `delete` messages.
6. **Personal Block Lists (`/chatBlocks/{userId}/blocked/{blockedUid}`)**: Strictly private to `isOwner(userId)`.
7. **Server-Enforced Mutes (`/chatMutes/{userId}`)**: Readable by `isOwner(userId)` or Admin Master; writable strictly by Admin Master.
8. **Moderation Reports (`/chatReports/{reportId}`)**: Creatable by any verified player referencing an existing message in a room they can access (`status == 'open'`); `list`, `update`, and `delete` strictly restricted to Admin Master.

## 2. The "Dirty Dozen" Attack Payloads (Expected: `PERMISSION_DENIED`)
1. **Cross-City/Cross-State Room Sneaking**: Player registered in `Barretos, SP` tries `list` or `create` on `/chatRooms/state_RJ/messages` or `/chatRooms/city_curitiba_PR/messages`.
2. **Muted User Bypass**: User with active `/chatMutes/{uid}` tries to `create` a message in `/chatRooms/general/messages`.
3. **Message Length Overflow**: Player sends a 600-character message (`> 500` limit).
4. **Sender Impersonation**: Player A tries to `create` a message with `playerId: "playerB"`.
5. **Message History Tampering**: Non-admin player tries to `update` or `delete` an existing chat message.
6. **Non-Admin Mute Escalation**: Regular player writes to `/chatMutes/victimUid`.
7. **Report Queue Scraping**: Regular player calls `list /chatReports`.
8. **Fake Report Status Injection**: Player creates a report with `status: "resolved"` or references a non-existent `messageId`.
9. **Cross-Tenant Block List Read/Write**: Player A reads or modifies `/chatBlocks/playerB/blocked/playerC`.
10. **Email Spoofing Attack**: Unverified account (`email_verified: false`) with Admin Master email attempts admin moderation or settings write.
11. **Shadow Field Injection**: Client sends extra ghost fields on `chatMessages`, `chatProfiles`, `chatReports`, or `chatMutes`.
12. **Timestamp Forgery**: Client sends backdated `createdAt` instead of `request.time`.
