# ScrollFix: progress

Status page for ScrollFix cofounders. It is served by GitHub Pages from the `main` branch root:

https://shannon319.github.io/scrollfix-progress/

The page is shared by link. `robots.txt` disallows crawlers, and the HTML sends `noindex, nofollow`.

All content lives in [`data/progress.json`](data/progress.json). [`index.html`](index.html) renders that file. [`progress.md`](progress.md) is a Markdown mirror for people and assistants that do not run JavaScript. [`llms.txt`](llms.txt) points at both.

## Update the page

1. Edit `data/progress.json` only. Do not hand-edit `progress.md`.
2. Run `node scripts/build-md.mjs`.
3. Commit `data/progress.json` and `progress.md`.

On a push to `main` that changes `data/progress.json` or `scripts/build-md.mjs`, [`.github/workflows/progress-md.yml`](.github/workflows/progress-md.yml) regenerates `progress.md` and commits it if it changed. Run the script locally anyway so the commit you push is already current.

Do not invent metrics, user counts, quotes, or dates. If you do not know a date, use `null`.

## Add a log entry

Insert a new object at the **start** of the `log` array (newest first):

```json
{
  "date": "2026-12-12",
  "title": "Short title",
  "summary": "What happened.",
  "workstream": "quora",
  "links": [
    { "label": "Link label", "url": "https://example.com/" }
  ]
}
```

- `date` is `YYYY-MM-DD`, or `null` when you do not have a date.
- `workstream` is a workstream `id`, or `null`.
- `links` can be `[]`.
- Set `meta.last_updated` to the day you are recording.
- If this changes what is in flight, edit `now` and that workstream's `status` and `summary`.
- Run `node scripts/build-md.mjs` and commit both files.

## Schema

`schema_version` is `2`.

| Field | Shape |
| --- | --- |
| `meta` | `title`, `subtitle`, `last_updated` (`YYYY-MM-DD`), `schema_version` |
| `about` | `summary`, `pricing`, `cofounders`, `links[]` of `{label, url}` |
| `weeks[]` | `{label, start, items[]}`. Item: `{title, kind` (`new` or `updated`), `status, links[]}` |
| `accomplishments[]` | Channel cards: `{id, title, href?, note?, workstream?, bullets[]}` |
| `bullets[]` | `{text, url?, pill?}`. Add `url` whenever a link exists. |
| `now[]` | In-flight work: `{title, summary, workstream, bullets?}` |
| `decisions[]` | `{id, title, summary, options[] of strings, workstream, bullets?}` |
| `workstreams[]` | `{id, name, status, summary, bullets?, links[]}`. `status` is `done`, `in progress`, `on hold`, `needs a decision`, or `planned` |
| `log[]` | Newest first: `{date` or `null`, `title`, `summary`, `links[]`, `workstream` or `null}` |

The page opens on `#done-this-week`. Other tabs: `#next-week`, `#needs-your-decision`, `#all-done`, `#log`. Edit `views` in `data/progress.json` for those tabs. `views.done_this_week` and each week in `views.all_done` use `{channel, items[{text, tag: new|updated, links}]}`. `views.next_week` is a list of sentences. `views.decisions` is `{text, links?}`.
