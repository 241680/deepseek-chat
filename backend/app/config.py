from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "mysql+pymysql://deepseek:deepseek@127.0.0.1:3306/deepseek_chat?charset=utf8mb4"
    jwt_secret: str = "dev-secret-change-me-32bytes-minimum-length!"
    jwt_algorithm: str = "HS256"
    jwt_expire_days: int = 7
    provider_mode: str = "mock"  # mock | real
    search_provider: str = "bing"  # bing | wikipedia | duckduckgo | local
    deepseek_api_key: str = ""
    deepseek_base_url: str = "https://api.deepseek.com"
    cors_origins: str = "http://localhost:5173,http://localhost:8080,http://127.0.0.1:5173"

    @property
    def cors_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()
