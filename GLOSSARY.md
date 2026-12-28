# Komodo Mailgun alerter

Turns alerts raised by Komodo into emails sent through Mailgun.

## Language

**Alerter**:
The Komodo resource that decides which **Alerts** go to which address. Komodo creates it disabled.
_Avoid_: Using it for this service

**Mailgun alerter**:
This service. An **Alerter** in Komodo points at it.
_Avoid_: Alerter, bridge

**Alert**:
A message from Komodo, usually about one of its resources. It is either about a condition that opens and resolves, or a one-off event such as a **State change**.
_Avoid_: Notification

**State change**:
An **Alert** that a stack or deployment went from one state to another. It is an event, not a problem, so it has no severity and never resolves.

**Preheader**:
The short text an inbox shows after an email's subject. It says what happened, starting with the detail.
_Avoid_: Preview, snippet
