"""Google sign-in verifier: a separate Lambda function, outside the VPC, so it can reach Google.

Why a separate function: checking a Google ID token needs Google's current public keys, which Google
rotates every few days and serves from googleapis.com. The API's function runs inside the VPC next to the
database and has no internet access (a NAT gateway would cost about $35 a month). This function has
internet but no database: it checks the Google token and answers with a short-lived assertion signed with
GOOGLE_ASSERTION_SECRET, which only the API accepts (POST /api/auth/google).

Flow: browser -> Google button -> ID token -> POST here -> assertion -> POST /api/auth/google -> login token.
"""
