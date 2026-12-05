"""Entry point for AWS Lambda: the function's handler is set to `app.lambda_handler.handler`.

Lambda passes each HTTP request as an event (from a Function URL); Mangum turns it into a normal ASGI request
for the FastAPI app and the response back into what Lambda expects. Locally the app still runs with uvicorn.
"""
from mangum import Mangum

from app.main import app

# The app has no startup/shutdown hooks, so skip the ASGI lifespan step.
handler = Mangum(app, lifespan="off")
