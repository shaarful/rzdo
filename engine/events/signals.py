"""Signals the events app sends. Moderation listens to them; events never imports moderation."""
from django.dispatch import Signal

# A new pending event was made from LLM output. Arguments: event.
event_created = Signal()

# A pending event nobody had touched was updated from a new extraction of its article.
# Arguments: event, changes ({field: [old, new]}).
event_refreshed = Signal()

# The article of an event a moderator already worked on was extracted again; the event was
# kept as it was and flagged source_updated. Arguments: event.
event_source_updated = Signal()

# The article no longer reports this untouched pending event, so it was withdrawn.
# Arguments: event.
event_withdrawn = Signal()
