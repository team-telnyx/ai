_opted_out: set[str] = set()


def opt_out(number: str) -> None:
    _opted_out.add(number)


def latest_order_status(number: str) -> str:
    return "Your latest order is out for delivery."


def mark_failed(sid: str, error_code: str | None) -> None:
    print("failed", sid, error_code)


def mark_delivered(sid: str) -> None:
    print("delivered", sid)
