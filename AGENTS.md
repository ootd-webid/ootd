# OOTD maintenance

- Read current callers, storage policies, and relevant tests before changing media flows.
- Keep browser upload, Studio relay, and Storage size and MIME contracts aligned. Shared browser/Worker limits live in lib/video-policy.ts.
- Preserve retry confirmation before retrying uploads whose response was lost.
- Run repository typecheck, relevant tests, and builds. Check CI on the final PR commit.
- Media workflow success and application build success are separate results. Report both when changing media processing.
- Diagnose the failing stage before changing conversion or validation rules. Preserve source archives on failure.
- Include failed-network, duplicate/retry, and legacy-file cases when changing uploads.
- The owner merges pull requests. Production archive conversion runs only from main through the existing authenticated workflow.
