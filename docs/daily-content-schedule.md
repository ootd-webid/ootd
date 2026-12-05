# Daily OOTD publishing schedule

All times use Asia/Jakarta (WIB).

| Channel | Time | Content |
| --- | --- | --- |
| Journal | 07:00 | One article with narration |
| Facebook and Instagram | 09:00 | Product Reel |
| Facebook and Instagram | 12:00 | Editorial narrative (Instagram uses a photo) |
| Facebook and Instagram | 19:00 | Product Reel |
| Threads | 08:00 | Narrative |
| Threads | 10:00 | Product |
| Threads | 16:00 | Narrative |
| Threads | 19:30 | Product |

Live configuration is stored in the existing social, Facebook editorial, Instagram editorial, Threads strategy and Journal settings tables. The owner requested these daily quantities. Four-slot Threads plans alternate narrative/product/narrative/product.

Reels rotate current available product videos, prioritizing assets used least recently on the same channel and mixing equal-priority candidates with a stable slot seed. At most one video is selected per post. A video is not reused within six hours on a channel. Products without eligible video cannot fill a Reel slot.

Threads product slots mix current video and photo assets. If video is unavailable, the existing photo or text fallback remains available. Cache preparation and safe pre-send retry include video slots.

Changing a schedule rebuilds unsent automatic plans only. Published, sending and uncertain receipts require inspection and must not be resent. Future Instagram editorial slots removed from the cadence are archived. Journal still requires the current narration revision before automatic publication.
