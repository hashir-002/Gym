# Admin API

Set `ADMIN_REGISTRATION_KEY`, `RESEND_API_KEY` and `RESEND_FROM_EMAIL` in the server's `.env` alongside `JWT_SECRET` and `MONGODB_URI`. Use a sender address authorized by the Resend account. Keep provisioning and email keys off client devices.

## Provisioning

Send `POST /register-admin` with the `X-Admin-Key` header set to `ADMIN_REGISTRATION_KEY` and a JSON body containing `name`, `email` and `password`. Registration returns HTTP 201 with `{ token, user }`. Existing admins use `POST /login` with email and password. The admin password reset route `PATCH /reset-password/:id` also requires `X-Admin-Key`.

## Admin requests

Send `Authorization: Bearer <token>` on every request below. Missing or invalid tokens return 401. Accounts without the admin role receive 403. PATCH requests use a MongoDB document ID and need no body.

| Request | Successful response |
| --- | --- |
| `GET /admin/get-users` | All accounts across roles, excluding passwords and version keys |
| `PATCH /admin/approve-expert/:id` | Sets is_approved for an expert and returns their account without the password |
| `GET /admin/get-exercises` | Exercises, newest first |
| `POST /admin/create-exercise` | Send name, category from the Exercise enum and image_url from Cloudinary (dspzxvbki). Returns the exercise with HTTP 201. |
| `GET /admin/get-subscriptions` | All subscription records |
| `GET /admin/get-recommenders` | All recommender records |
| `PATCH /admin/approve-subscription/:id` | Active subscription. The linked user's `is_subscribed` becomes true in the same transaction. On activation the recommender whose referral_code matches the non-empty referal_coupon earns 19 coins in the same transaction. Repeating approval while active does not award more coins. The account receives `profile:updated` after commit. |
| `PATCH /admin/pay-recommender/:id` | Recommender with zero coins. Dues stay unchanged. This endpoint does not transfer money. |
| `PATCH /admin/approve-recommender/:id` | Approved recommender with a referral code and Resend acceptance timestamp |

Malformed IDs return 400. Missing records and subscriptions with no linked user return 404.

## Recommender approval

The code combines the last three mobile digits, including leading zeroes, with a millisecond timestamp. Missing or invalid contact details return 422. Missing email configuration returns 503 before approval.

If Resend fails or times out, the API returns 502 and keeps the approval and code. Retry the same PATCH. The request reuses the code and Resend idempotency key. Once `referral_email_accepted_at` is stored, further approvals skip email. Acceptance does not confirm inbox delivery.

## Database and tests

Subscription approval requires a MongoDB replica set or sharded cluster. For an existing deployment, check the indexes on `recommenders`. Verify that `unique_assigned_referral_code` exists before retiring an older `referral_code_1` unique index. The older index can still block multiple pending records with missing or null codes. The application does not drop indexes.

Run `npm test` for the standard suite. Set `MONGOD_BINARY` to the full path of a local `mongod` executable to include the isolated replica-set test. It uses a temporary database and mocks Resend.
