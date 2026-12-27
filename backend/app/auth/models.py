from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, StringConstraints

Phone = Annotated[str, StringConstraints(pattern=r"^[0-9]{10}$")]
Badge = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9-]{3,40}$")]
Code = Annotated[str, StringConstraints(pattern=r"^[0-9]{6}$")]


class Payload(BaseModel):
    model_config = ConfigDict(extra="forbid")


class CitizenRequest(Payload):
    phone: Phone
    purpose: Literal["login", "signup"] = "login"


class RegistrarRequest(Payload):
    badge: Badge


class Verification(Payload):
    challenge_id: UUID
    code: Code


class CitizenLogin(Verification):
    phone: Phone


class RegistrarLogin(Verification):
    badge: Badge
