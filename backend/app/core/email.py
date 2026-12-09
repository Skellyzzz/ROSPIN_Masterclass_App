"""Sending email: through Amazon SES's SMTP interface on AWS, or printed to the console locally.

On Lambda the API has no internet, so it reaches SES through a VPC endpoint (com.amazonaws.<region>.email-smtp)
with private DNS: the usual SES SMTP host name then resolves inside the VPC. While the SES account is in its
sandbox, SES only delivers to addresses verified in the SES console.
"""
import logging
import smtplib
from email.message import EmailMessage

from app.core.config import settings

log = logging.getLogger(__name__)


def send_email(to: str, subject: str, text: str) -> bool:
    """Send a plain-text email. Returns False instead of raising: a failed email must not fail the request
    (the user can ask again), it is only logged."""
    message = EmailMessage()
    message["From"] = settings.email_from
    message["To"] = to
    message["Subject"] = subject
    message.set_content(text)

    if settings.email_mode == "console":
        print(f"\n----- email (EMAIL_MODE=console, not sent) -----\n{message}\n-----", flush=True)
        return True
    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as smtp:
            smtp.starttls()
            smtp.login(settings.smtp_username, settings.smtp_password.get_secret_value())
            smtp.send_message(message)
        return True
    except (smtplib.SMTPException, OSError):
        log.exception("Could not send email %r", subject)
        return False
