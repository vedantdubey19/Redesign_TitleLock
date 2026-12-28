"""OTP provider adapters. Challenge ownership and consumption stay in the API."""
import hmac
import json
import logging
import re
import secrets
from dataclasses import dataclass
from http.client import HTTPException as HTTPTransportError, HTTPSConnection
from urllib.parse import urlencode

from fastapi import HTTPException

from .delivery import local_delivery

logger = logging.getLogger(__name__)
VERIFICATION_REFERENCE = re.compile(r"[A-Za-z0-9._:-]{1,128}")
DEFAULT_VERIFY_NOW_LIFETIME = 60


@dataclass(frozen=True)
class Delivery:
    digest: str = ""
    reference: str | None = None
    lifetime: int = 300


class MockOTP:
    def __init__(self, secret):
        self.secret = secret.get_secret_value().encode()

    def digest(self, challenge, purpose, identifier, code):
        message = f"{challenge}:{purpose}:{identifier}:{code}"
        return hmac.digest(self.secret, message.encode(), "sha256").hex()

    def send(self, challenge, purpose, identifier, phone):
        code = f"{secrets.randbelow(1000000):06d}"
        try:
            local_delivery(challenge, phone, code)
        except OSError:
            raise HTTPException(503, "OTP delivery is unavailable") from None
        return Delivery(digest=self.digest(challenge, purpose, identifier, code))

    def check(self, row, code):
        digest = self.digest(row["id"], row["purpose"], row["identifier"], code)
        return hmac.compare_digest(digest, row["digest"])


class VerifyNow:
    def __init__(self, token):
        self.token = token.get_secret_value()

    def request(self, method, endpoint, params):
        connection = HTTPSConnection("cpaas.messagecentral.com", timeout=4)
        try:
            connection.request(method, f"{endpoint}?{urlencode(params)}",
                               headers={"authToken": self.token, "Accept": "application/json"})
            reply = connection.getresponse()
            if reply.status >= 500 or 300 <= reply.status < 400:
                logger.warning("VerifyNow %s returned HTTP %d", endpoint, reply.status)
                raise ValueError
            response = json.loads(reply.read(32769))
            if not isinstance(response, dict):
                raise ValueError
            code = str(response.get("responseCode", ""))
            if not 200 <= reply.status < 300 or code != "200":
                safe_code = code if code.isascii() and len(code) == 3 and code.isdecimal() else "unknown"
                logger.warning("VerifyNow %s returned HTTP %d, response code %s",
                               endpoint, reply.status, safe_code)
            return response
        except (OSError, HTTPTransportError, ValueError) as exc:
            logger.warning("VerifyNow %s request failed (%s)", endpoint, type(exc).__name__)
            raise HTTPException(503, "OTP service is unavailable") from None
        finally:
            connection.close()

    def send(self, challenge, purpose, identifier, phone):
        response = self.request("POST", "/verification/v3/send",
                                {"countryCode": "91", "flowType": "SMS",
                                 "mobileNumber": phone, "otpLength": 6})
        data = response.get("data")
        if str(response.get("responseCode")) == "200" and isinstance(data, dict):
            raw_reference = data.get("verificationId")
            if type(raw_reference) in (str, int) and VERIFICATION_REFERENCE.fullmatch(str(raw_reference)):
                lifetime = str(data.get("timeout", ""))
                seconds = DEFAULT_VERIFY_NOW_LIFETIME
                if re.fullmatch(r"[0-9]{1,5}", lifetime) and int(lifetime) > 0:
                    seconds = min(300, int(lifetime))
                return Delivery(reference=str(raw_reference), lifetime=seconds)
            logger.warning("VerifyNow returned no usable verification reference")
        elif str(response.get("responseCode")) == "200":
            logger.warning("VerifyNow returned a send success without verification data")
        raise HTTPException(503, "OTP delivery is unavailable")

    def check(self, row, code):
        reference = row["provider_ref"]
        if not reference:
            return False
        response = self.request("GET", "/verification/v3/validateOtp",
                                {"verificationId": reference, "code": code})
        status = str(response.get("responseCode"))
        if status in {"505", "702", "703", "705"}:
            return False
        data = response.get("data")
        if status == "200" and isinstance(data, dict):
            return (str(data.get("verificationId")) == reference
                    and data.get("verificationStatus") == "VERIFICATION_COMPLETED")
        raise HTTPException(503, "OTP service is unavailable")


def otp_provider(config, purpose):
    if config.otp_provider == "mock" and config.otp_secret:
        return MockOTP(config.otp_secret)
    if config.otp_provider == "verify_now" and config.verify_now_auth_token and purpose != "registrar":
        return VerifyNow(config.verify_now_auth_token)
    raise HTTPException(503, "OTP delivery is unavailable")
