"""Signals the llm app sends. Later stages listen to them, so llm never imports them."""
from django.dispatch import Signal

# Sent after the transaction that stored an article's extraction commits.
# Arguments: extraction (ArticleExtraction), with its new ExtractedEvent rows.
extraction_saved = Signal()
