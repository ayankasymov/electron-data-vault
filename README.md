# Data Vault

A small Electron desktop app, written in TypeScript, for keeping key–value pairs organized by profile. The interface has a profile sidebar and a simple list over an ocean backdrop. No server or account is required.

## Run

Requires Node.js 22.12 or newer and npm.

```sh
npm install
npm start
```

## Use

- Create profiles using **New profile**, then switch between them in the sidebar.
- The selected profile appears at the top. Open its **Profile options** menu to rename or delete it.
- Choose **Add entry** to save a key and a value. Values can contain multiple lines or be empty.
- Set **Value visibility** to **Hidden** when adding or editing an entry to mask it in the list and editor. **Show value** temporarily reveals it in the editor. Clicking the row still copies the original value. Hidden entries are searchable by key only.
- Click a list row to copy its exact value. Focus a row and press Enter or Space to copy with the keyboard.
- Open a row's **…** menu (shown on hover or keyboard focus), or right-click the row, to copy, edit, or delete it. Deletions ask for confirmation. There are no favorite icons or checkboxes.
- Use the search icon to search keys and values. Ctrl+K (Cmd+K on macOS) opens search; Ctrl+N (Cmd+N) adds an entry.
- Choose **Keep on top** beside the profile name to pin a compact, resizable list-only window above other windows. The sidebar, search, and status are hidden, and any search filter is cleared. Copying, adding, and editing still work. Drag its header to move it; use **Restore full window** to unpin and restore the previous window size and position. This mode lasts until restored or the app closes.
- Changes save automatically. Profile names must be unique (case insensitive); keys must be unique within a profile (case sensitive).

## Data

**Show data file** opens the folder containing `vault.json` in Electron's per-user application-data directory (`%APPDATA%` on Windows). The file contains all profiles:

```json
{
  "version": 1,
  "profiles": [
    {
      "id": "generated-uuid",
      "name": "Personal",
      "entries": [
        {
          "id": "another-generated-uuid",
          "key": "API_URL",
          "value": "https://example.com",
          "hidden": false,
          "updatedAt": "2026-12-01T00:00:00.000Z"
        }
      ]
    }
  ]
}
```

Data is plain JSON, **not encrypted**, including values marked hidden. Hiding masks the on-screen display only. Existing entries without a `hidden` flag remain visible. It is suitable for a simple local store; it is not a password manager. Values copied to the system clipboard stay there until replaced.

Each save replaces the file through a temporary file, and `vault.json.bak` retains the preceding saved version. Close the app before editing or restoring JSON manually. An unreadable or invalid file stops startup with an error rather than resetting your data. To recover, preserve a copy of the affected file, then replace it with a valid backup.

## Verify and package

```sh
npm run typecheck # Strict TypeScript checking, including tests
npm run compile  # Type-check and compile the app into dist/
npm test         # Persistence, validation, backups, failed saves
npm run test:e2e # Real Electron UI, clipboard, hidden values, pin/restore, persistence
npm run build   # Unpacked Windows app: release/win-unpacked/Data Vault.exe
npm run dist    # Windows installer and portable executable in release/
```

End-to-end tests use a separate temporary vault. To test an already packaged executable, set `DATA_VAULT_TEST_EXECUTABLE` to its absolute path before running `npm run test:e2e`.

The app uses a sandboxed renderer with context isolation and a narrow IPC bridge; file and clipboard access happen in the main process. See [Electron's security guidance](https://www.electronjs.org/docs/latest/tutorial/security) and [Playwright's Electron documentation](https://playwright.dev/docs/api/class-electron) for the underlying APIs.

## Source layout

- `electron/`: TypeScript main process, preload bridge, and JSON store.
- `src/renderer.ts`: typed UI logic; `src/index.html` and `src/styles.css`: layout and styling.
- `shared/types.ts`: shared data models and typed IPC contracts.
- `scripts/build.ts`: esbuild compilation and local asset copying. JavaScript is generated only in the ignored `dist/` folder.
- `tests/`: TypeScript storage tests and Playwright Electron tests.
- `src/assets/shoreline.png`: bundled background, generated with the built-in imagegen tool. Its prompt is recorded in [the asset notes](src/assets/README.md).
