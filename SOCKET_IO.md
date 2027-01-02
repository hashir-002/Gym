# Socket.IO client guide

Connect to the backend origin after login or registration. Use the same JWT as the HTTP API. The server joins the account's private room automatically. All connected devices for that account receive events.

```js
import { io } from 'socket.io-client';

const socket = io(apiOrigin, { auth: { token } });
socket.on('connect_error', error => console.error(error.message));
socket.on('socket:ready', () => refreshCurrentScreen());
socket.on('message:new', message => upsertMessage(message));
socket.on('conversation:requested', conversation => upsertConversation(conversation));
socket.on('conversation:approved', conversation => upsertConversation(conversation));
```

Use your app's own refresh and upsert functions. Fetch initial data and missed changes through the GET routes on every `socket:ready`. Use the record's `_id` to merge events and HTTP responses. Close the socket on logout. The server disconnects expired tokens. After signing in again, set `socket.auth = { token: newToken }` and call `socket.connect()`.

## Sending messages

Send once using either the existing POST endpoint or the socket. Both paths save the message and deliver `message:new` to both participants, including the sender. The server sets the sender and time. A member can send the first message with `{ expert_id, message, client_id }` via `message:send`. This returns `{ conversation, message }` and reuses an existing thread. Send later messages with `conversation_id`. Reuse the same client_id for a retry of the same message. Approvals use HTTP and broadcast a socket event.

```js
const result = await socket.timeout(5000).emitWithAck('message:send', {
  conversation_id: conversationId,
  message: text,
});
if (result.error) console.error(result.error);
else upsertMessage(result.message);
```

If the acknowledgement times out, reload the conversation before retrying to avoid duplicates. Without an acknowledgement callback, listen for `message:error` with payload `{ error }`.

## Unread messages

Each inbox row includes the other account in peer, the latest message in last_message, and two ordered strings. Show unread when last_incoming > read_through. Send conversation:read with { conversation_id, message_id } and an acknowledgement callback only for the latest visible incoming message. The server broadcasts the saved { conversation_id, read_through } to that reader's devices. Keep the newer position when merging responses.

## Server events

| Event | Payload | Recipients |
| --- | --- | --- |
| `socket:ready` | `{ socket_id, connected_at }` | Connecting socket |
| `profile:updated` | Profile without password | Account |
| `password:changed` | `{ _id }` | Account |
| `conversation:requested` | Conversation, followed by a separate first message event | User and expert |
| `conversation:approved` | Updated conversation | User and expert |
| `message:new` | Saved message | User and expert |

Workout and nutrition events use the prefixes `workout-day`, `workout-exercise`, `nutrition-target` and `nutrition-log`. Each has three events. For example, `nutrition-log:created` and `nutrition-log:updated` deliver the saved record, and `nutrition-log:deleted` delivers `{ _id }`. Only the owning account receives them. Refresh the overview when workout days, workout exercises or nutrition targets change.

## Deployment

Set `CORS_ORIGIN` to the comma-separated frontend origins. Rooms use the default single-process adapter. The prototype's public password reset by ID must be secured before exposing this backend to untrusted clients. A password change notification does not revoke existing JWTs.
