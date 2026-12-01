import uuid
import re
from typing import Annotated

from pydantic import (
    BaseModel, ConfigDict, Field, SecretStr, StringConstraints,
    field_validator, model_validator,
)


class Me(BaseModel):
    user_id: uuid.UUID
    email: str | None


class PasswordResetRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: Annotated[str, StringConstraints(
        strip_whitespace=True, min_length=3, max_length=254,
        pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$",
    )] = Field(description="Email пользователя. Ответ не раскрывает наличие аккаунта.")


class PasswordResetConfirm(BaseModel):
    model_config = ConfigDict(extra="forbid")

    new_password: SecretStr = Field(
        min_length=8, max_length=128,
        description="8–128 символов, минимум одна заглавная латинская/русская буква и спецсимвол, как при регистрации",
    )
    confirm_password: SecretStr = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def validate_strength(cls, value: SecretStr) -> SecretStr:
        raw = value.get_secret_value()
        if (
            not re.search(r"[A-ZА-Я]", raw)
            or not any(char in '!@#$%^&*(),.?":{}|<>' for char in raw)
            or any(ord(char) < 32 or ord(char) == 127 for char in raw)
        ):
            raise ValueError("Нужны заглавная буква и спецсимвол; управляющие символы запрещены")
        return value

    @model_validator(mode="after")
    def matching_passwords(self):
        if self.new_password.get_secret_value() != self.confirm_password.get_secret_value():
            raise ValueError("Пароли не совпадают")
        return self


class PasswordResetMessage(BaseModel):
    message: str
