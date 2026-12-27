# ATLAS V1 and UI development workflow

## Branches
- main: stable, recoverable V1 source checkpoint. Do not develop redesign work directly on main.
- ui-redesign: starts from the exact verified V1 commit; future UI changes and their tests belong here.

The V1 snapshot preserves the current checkout, including completed token/control/shell design-migration steps. It is not a claim that the redesigned UI is finished, that the prototype is hosted, or that external Google configuration works.

## Review and merge
1. Work in ui-redesign, commit small coherent changes, and keep server API contracts, RBAC, integer paise and PostgreSQL transaction rules intact.
2. If a later fix is needed on main, apply the isolated fix, then merge main into ui-redesign before reviewing further changes. Avoid parallel changes to the same components. A branch reduces conflict risk but cannot guarantee zero conflicts.
3. Run npm run build, npm run lint, npm test, npm run verify:local and the relevant design/browser checks before requesting a merge. Keep failing results and evidence. The full verifier resets only the named disposable test database.
4. Review a pull request into main; merge only after the candidate approves the working design, real regression passes and differences are understood. Never force-push shared history.
5. Keep the stable commit reference available even after later merges.

## Repository hygiene
Private repository: https://github.com/sanay7-devv/AtlasFMS. No visibility change or deployment authorized by a source push. Never commit .env, tokens, DB dumps, raw QR codes, local log files, dependencies/build output, raw design references, ZIPs, the local pitch, or the raw reviewer input snapshot. The included review findings, testing summary and AI prompts disclose the workflow and its limitations accurately.

Clean-clone setup follows README.md. The candidate's Git identity should be preserved; no synthetic author or fabricated AI attribution. The working directory may include ignored local material used for design and rehearsal; do not delete it to prepare a commit.
