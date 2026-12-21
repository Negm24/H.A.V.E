"""Durable, localized reminders for the current phase of paid collection."""
from datetime import timedelta

from django.conf import settings
from django.core.mail import send_mail
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from django.utils.html import format_html

from apps.orders.models import CollectionReminder, Order, ReservationRequest


def schedule_reminders(order):
    day = timedelta(days=1)
    final = order.collection_deadline - 2 * day
    milestones = [
        ("first", order.paid_at + day, order.paid_at + 2 * day),
        ("second", order.paid_at + 2 * day, order.collection_reserved_until),
        ("released", order.collection_reserved_until, order.collection_reserved_until + day),
        ("final", final, order.collection_deadline),
    ]
    rows = []
    for kind, due, obsolete in milestones:
        if kind == "final" and due <= order.paid_at:
            continue
        if kind != "final":
            if final > order.paid_at:
                obsolete = min(obsolete, final)
            if kind != "released":
                obsolete = min(obsolete, order.collection_reserved_until)
        obsolete = min(obsolete, order.collection_deadline)
        if due < obsolete:
            rows.append(CollectionReminder(order=order, kind=kind, due_at=due,
                obsolete_at=obsolete, next_attempt_at=due))
    CollectionReminder.objects.bulk_create(rows, ignore_conflicts=True)


def due_reminders(now):
    return CollectionReminder.objects.filter(sent_at__isnull=True, due_at__lte=now,
        obsolete_at__gt=now, next_attempt_at__lte=now, order__status="PENDING",
        order__collection_deadline__gt=now).filter(
        Q(lease_until__isnull=True) | Q(lease_until__lte=now)).order_by("due_at", "pk")


def reschedule_release(order):
    due = order.collection_reserved_until
    obsolete = min(due + timedelta(days=1), order.collection_deadline)
    final = order.collection_deadline - timedelta(days=2)
    if final > order.paid_at:
        obsolete = min(obsolete, final)
    CollectionReminder.objects.update_or_create(order=order, kind="released", defaults={
        "due_at": due, "obsolete_at": obsolete, "next_attempt_at": due,
        "sent_at": None, "lease_until": None, "attempts": 0,
    })


def send_reminder(reminder_id):
    order_id, kind = CollectionReminder.objects.values_list("order_id", "kind").get(pk=reminder_id)
    if kind == "released":
        # Serialize the time-sensitive notice with approval so it cannot be sent
        # for the old hold after a reset commits.
        with transaction.atomic():
            return _send_reminder(order_id, reminder_id)
    return _send_reminder(order_id, reminder_id)


def _send_reminder(order_id, reminder_id):
    with transaction.atomic():
        order = Order.objects.select_for_update().get(pk=order_id)
        now = timezone.now()
        reminder = due_reminders(now).select_for_update(of=("self",)).filter(pk=reminder_id).first()
        if not reminder or not order.email_receipt_to:
            return False
        if reminder.kind == "released" and reminder.due_at != order.collection_reserved_until:
            return False
        if reminder.kind in ("released", "final") and order.collection_reserved_until <= now:
            from apps.terminals.models import Terminal
            from .collection_services import _release_locked
            Terminal.objects.select_for_update().get(pk=order.terminal_id)
            _release_locked(order, now)
        reminder.attempts += 1
        attempt = reminder.attempts
        reminder.lease_until = now + timedelta(minutes=2)
        reminder.next_attempt_at = now + timedelta(seconds=min(3600, 30 * 2 ** min(attempt - 1, 7)))
        reminder.save(update_fields=["attempts", "lease_until", "next_attempt_at"])
    subject, message, html = _message(order, reminder.kind)
    try:
        sent = send_mail(subject, message, settings.DEFAULT_FROM_EMAIL, [order.email_receipt_to],
            html_message=html, fail_silently=False)
    except Exception:
        sent = 0
    changes = {"lease_until": None}
    if sent == 1:
        changes["sent_at"] = timezone.now()
    CollectionReminder.objects.filter(pk=reminder_id, attempts=attempt, sent_at__isnull=True).update(**changes)
    return sent == 1


def due_approvals(now):
    return ReservationRequest.objects.filter(status="APPROVED", email_sent_at__isnull=True,
        next_email_at__lte=now).filter(Q(email_lease_until__isnull=True) | Q(email_lease_until__lte=now)
        ).order_by("next_email_at", "pk")


def send_approval(request_id):
    with transaction.atomic():
        now = timezone.now()
        approval = due_approvals(now).select_for_update().filter(pk=request_id).first()
        if not approval:
            return False
        approval.email_attempts += 1
        attempt = approval.email_attempts
        approval.email_lease_until = now + timedelta(minutes=2)
        approval.next_email_at = now + timedelta(seconds=min(3600, 30 * 2 ** min(attempt - 1, 7)))
        approval.save(update_fields=["email_attempts", "email_lease_until", "next_email_at"])
    order = approval.order
    subject, message, html = _message(order, "approved", approval=approval)
    try:
        sent = send_mail(subject, message, settings.DEFAULT_FROM_EMAIL, [order.email_receipt_to],
                         html_message=html, fail_silently=False)
    except Exception:
        sent = 0
    changes = {"email_lease_until": None}
    if sent == 1:
        changes["email_sent_at"] = timezone.now()
    ReservationRequest.objects.filter(pk=request_id, email_attempts=attempt,
        email_sent_at__isnull=True).update(**changes)
    return sent == 1


def _message(order, kind, *, approval=None):
    ar = order.language == "ar"
    stamp = lambda value: timezone.localtime(value).strftime("%Y-%m-%d %H:%M")
    reserve = stamp(approval.approved_until if approval else order.collection_reserved_until)
    deadline = stamp(order.collection_deadline)
    if ar:
        title = {"first": "طلبك جاهز للاستلام", "second": "تذكير باستلام طلبك",
            "released": "انتهى حجز العبوات", "final": "يتبقى يومان للاستلام", "approved": "تمت الموافقة على إعادة الحجز"}[kind]
        body = (f"العبوات المتبقية محجوزة في {order.terminal.display_name} حتى {reserve}."
            if kind in ("first", "second") else "يمكنك استلام العبوات المتبقية من أي كشك تتوفر فيه.")
        dates, button = f"آخر موعد للاستلام: {deadline} بتوقيت القاهرة.", "عرض الطلب"
        if approval:
            count = sum(approval.approved_quantities.values())
            body = f"عدد العبوات المحجوزة: {count}. مكان الحجز: {order.terminal.display_name}. الحجز حتى {reserve} بتوقيت القاهرة."
    else:
        title = {"first": "Your order is ready to collect", "second": "A reminder to collect your order",
            "released": "Your stock reservation has ended", "final": "Two days left to collect",
            "approved": "Your reservation request was approved"}[kind]
        body = (f"Your remaining packs are reserved at {order.terminal.display_name} until {reserve} Cairo time."
            if kind in ("first", "second") else "Pick up your remaining packs at any kiosk that has them in stock.")
        dates, button = f"Collect by {deadline} Cairo time.", "View order"
        if approval:
            count = sum(approval.approved_quantities.values())
            body = f"Packs reserved at {order.terminal.display_name}: {count}. Reserved until {reserve} Cairo time."
    url = f"{settings.PAYMENTS_PUBLIC_BASE_URL}/orders/{order.pk}"
    html = format_html(
        '<div lang="{}" dir="{}" style="background:#f4f1fa;padding:24px;font-family:Arial,sans-serif">'
        '<div style="background:#fff;color:#262332;padding:24px;border-radius:16px;max-width:520px;margin:auto">'
        '<p style="color:#584d8c;font-weight:bold">H.A.V.E</p><h1>{}</h1><p>{}</p><p>{}</p>'
        '<p><bdi>{}</bdi></p><a href="{}" style="display:inline-block;background:#584d8c;color:#fff;'
        'border-radius:8px;padding:12px 20px;text-decoration:none">{}</a></div></div>',
        order.language, "rtl" if ar else "ltr", title, body, dates, order.order_number, url, button,
    )
    return f"H.A.V.E · {title}", f"{title}\n{order.order_number}\n{body}\n{dates}\n{button}: {url}", html
