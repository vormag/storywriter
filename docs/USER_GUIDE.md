# Storywriter User Guide

This guide covers installation, project organization, writing, lore, timelines, AI assistants, Git, PDF and EPUB export, local data, backups, and troubleshooting.

## Contents

- [Core concepts](#core-concepts)
- [Installing Storywriter](#installing-storywriter)
- [Creating and opening projects](#creating-and-opening-projects)
- [The workspace](#the-workspace)
- [Writing and formatting](#writing-and-formatting)
- [Lore](#lore)
- [Timeline](#timeline)
- [AI assistants](#ai-assistants)
- [Conversation history](#conversation-history)
- [Git integration](#git-integration)
- [PDF and EPUB export](#pdf-and-epub-export)
- [Project and application data](#project-and-application-data)
- [Backups and safe usage](#backups-and-safe-usage)
- [Troubleshooting](#troubleshooting)
- [Known limitations](#known-limitations)

## Core concepts

Storywriter is local-first. A project is an ordinary folder, and its Markdown and JSON files are the authoritative data. There is no proprietary manuscript database and no Storywriter account.

The application adds editing, navigation, pagination, AI, and export features over those files. You can inspect them with any text editor, commit them to Git, copy them between computers, and recover them without Storywriter.

Storywriter is designed for one person editing a local project. Do not open and edit the same project simultaneously in multiple Storywriter windows or on multiple machines without coordinating changes through Git.

## Installing Storywriter

### Windows

Download the Windows `.exe` release and run it. Windows may display a reputation warning for a new or unsigned build; inspect the release source and proceed only if you trust it.

### macOS

Choose the Apple Silicon build for an ARM Mac or the Universal build for compatibility with both ARM and Intel Macs. Copy Storywriter from the DMG into Applications.

Releases are unsigned and not notarized. On first launch, macOS may block the application. Use Finder's explicit **Open** action or the operating system's Privacy & Security controls if you trust the downloaded build.

### Linux

Download the AppImage, make it executable, and launch it:

```bash
chmod +x Storywriter-*.AppImage
./Storywriter-*.AppImage
```

Desktop integration varies by distribution and is not currently installed automatically.

### From source

Install Node.js 22 or newer and npm, then run:

```bash
npm ci
npm run dev
```

Electron downloads a platform-specific executable during installation. If moving between Windows, WSL, Linux, or macOS, remove `node_modules` and reinstall dependencies from the operating system that will run Storywriter.

## Creating and opening projects

### New project

Choose **+ New**, enter a title, and select a dedicated folder. Storywriter creates:

- `.storywriter_project.json`
- `story/chapter_001.md`
- `lore/`
- `agents/`
- `TIMELINE.md`
- `.aiindex/conversations/`
- `.aiindex/summaries/`

### Open an existing project

Choose **Open folder…** or select a recent project. A valid project contains `.storywriter_project.json` with a supported schema.

If the selected folder has no project marker, Storywriter adopts it and creates a new project structure inside it. Existing unrelated files are not shown in the project tree, but using a dedicated folder avoids mixing project data with other files.

If a marker already exists, `story/`, `lore/`, and `TIMELINE.md` must still exist. Storywriter reports an error rather than silently rebuilding those parts of a damaged existing project; a missing `agents/` directory is recreated.

### Recent projects

The welcome screen remembers up to twelve recent projects. Storywriter restores the last document, page, project-wide zoom, panel layout, timeline mode, and AI conversation when possible.

Moving or deleting a project outside Storywriter can leave a stale recent entry. Opening that entry will report that the folder no longer exists.

## The workspace

### Top toolbar

The top toolbar shows the project and active file and provides:

- PDF and EPUB export
- Git pull, commit, and push
- Light/dark theme toggle
- New/open/close project actions
- Project-tree and Assistant-panel toggles

### Project tree

Right-click a project item to create another item of the same type, rename it, or delete it. In Story, Lore, and Assets, **New folder** creates a folder inside the clicked folder or alongside the clicked file. **New asset** imports images. Encounters and Agents use flat lists. Timeline and project sections cannot be renamed or deleted.

To group chapters, right-click **Story** and choose **New folder**. Right-click a folder to create a chapter or another folder inside it. Drag a chapter onto a folder, or right-click the chapter and choose **Move to folder…**. Choose **Story** to move it back to the top level.

Groups are subfolders on disk. Moving chapters preserves their numbers. Chapter numbering and export order apply to the entire story, including nested groups.

The toolbar also provides these actions.

- **+** to add a chapter, lore page, lore category, or agent.
- **↻** to rescan the project after external filesystem changes.
- **⋮** to rename or delete the selected item.

Click the filename in the top bar to edit it. Press Enter to apply or Escape to cancel. The folder and extension stay fixed, and the title inside the file stays the same. Timeline has a fixed filename.

For chapters, edit just the number. If the number is free, only that chapter moves. If it is taken, the existing chapter at that number and all later chapters move up one number, excluding the chapter you are moving. For example, changing chapter 1 to 2 moves the original chapters 2 and 3 to 3 and 4. Chapter 1 is then vacant.

Using **Rename** in the project tree changes a chapter’s heading and preserves its numbered filename and ordering. Renaming lore items changes filesystem names to lowercase underscore-separated slugs and updates direct project-relative Markdown links where supported.

Deleting a folder recursively deletes its contents. This is a filesystem deletion; commit or back up the project first.

### Resizing panels

Drag the narrow separators between panels. Double-click a separator to restore its default width. Panel visibility and widths are remembered per project.

### Theme

The light/dark toggle changes application chrome. Manuscript pages remain white to preserve the paper view. Theme preference is remembered for the application.

## Writing and formatting

### Autosave

Storywriter autosaves roughly half a second after editing stops. The toolbar displays the current save state. Before switching documents, running Git operations, exporting, or sending an AI message, Storywriter saves pending changes.

Writes use a temporary file and replacement operation to reduce the risk of partial files. This does not replace backups or version control.

### Page view

Chapters and lore pages use a vertically stacked paper view. Project page settings currently support A4 and Letter data, with margins stored in `.storywriter_project.json`.

The page footer shows a page number. Page count and current page appear in the editor toolbar.

### Typography

Font family and base size are project-wide settings. They are saved in the project marker and affect every chapter and lore page.

- Literata is bundled and is the default at 16px.
- Installed system fonts appear in a searchable, previewed font selector.
- Heading sizes are derived from the base size.
- Zoom is project-wide and does not change the saved font size or intended pagination.

If a system font is unavailable on another computer, the editor falls back to an available serif font. Use bundled Literata when consistent cross-device appearance matters.

### Proofreading

Storywriter checks US English in chapters and lore as you type. Checks run locally using Harper and additional punctuation rules. They require no internet connection or API key. The checker skips links and code.

- Red underlines flag spelling and typos. Blue underlines flag grammar or punctuation, including missing commas, spacing, and possible missing sentence endings.
- Right-click an underline to see suggestions. Choose a replacement to apply it, or **Ignore** to dismiss the occurrence. A visible `␣` represents a space. Undo works on accepted corrections.
- Use **Add to dictionary** for names or invented words. The dictionary is shared by projects on this computer.
- Open the checkmark beside **Undo** to review suggestions in order, remove dictionary entries, or turn off **Check as I type**.

Underlines and dictionary entries stay out of Markdown and exported books. Proofreading only changes your text when you accept a suggestion.

### Automatic punctuation

The document editor replaces these shortcuts as you type. Press **Backspace** immediately after a replacement to restore the original characters.

| Type | Result |
| --- | --- |
| `--` | — (em dash) |
| `...` | … (ellipsis) |
| `(c)`, `(r)`, `(tm)` | ©, ®, ™ |

Quotes and apostrophes stay as typed. Pasted text, existing documents, and code blocks keep their original punctuation. Type `***` on its own line and press Enter or Space to insert a centered scene break. Typing `---` at the start of a paragraph still creates a horizontal rule.

### Toolbar and shortcuts

- **B** or `Ctrl+B` / `Cmd+B`: bold
- **I** or `Ctrl+I` / `Cmd+I`: italic
- `Ctrl+F` / `Cmd+F`: find text in the current document
- `Ctrl+Shift+F` / `Cmd+Shift+F`: search all project documents
- **H1**, **H2**, **H3**: toggle headings
- **↶**, **↷**: undo and redo
- **↵**: insert an explicit page break
- **−**, **+**, **1:1**: zoom controls

An explicit page break is stored as:

```markdown
<!-- pagebreak -->
```

Search opens in a compact bar at the top of the window and is case-insensitive. Use **‹** / **›**, `Shift+Enter`, or `Enter` to move between results; the bar shows the current position and total result count. Project search includes chapters, lore, the timeline, and agent configurations.

### Links

Relative Markdown links to `story/`, `lore/`, or `TIMELINE.md` navigate inside Storywriter. HTTP, HTTPS, and mail links open through the operating system. Unsafe or unsupported URL schemes are rejected.

### Selecting text for AI

Select text in the document before moving to the Assistant input. Storywriter preserves a visible highlight and includes the selected text as context in the next AI request. Opening another file invalidates the previous selection context.

## Lore

Lore pages are Markdown files beneath `lore/`. Storywriter does not enforce page templates or category names.

Typical categories include:

```text
lore/
├── characters/
├── places/
├── events/
├── factions/
└── systems/
```

Nested folders are supported. The first `# Heading` is used as the tree label where possible.

When adding a lore page, choose the target category. If no category exists, Storywriter can create the page under `lore/notes`.

## Timeline

The timeline is stored in `TIMELINE.md` as a four-column Markdown table:

```markdown
| Date | Time | Event | Lore |
| --- | --- | --- | --- |
| 2050-03-17 | 08:30 | Mara reaches Bellhaven | [Bellhaven](lore/places/bellhaven.md) |
| 2050-03-17 |  | The northern gate closes |  |
```

### View mode

View mode groups events by date and displays the weekday:

```text
2050-03-17 (Thursday)
 • (08:30) Mara reaches Bellhaven (source)
 • The northern gate closes
```

The source link opens the associated lore page.

### Edit mode

Edit mode provides:

- A calendar date picker
- An optional time picker
- Event text
- An optional lore-page selector
- Per-row deletion
- **+ Event** and **Rearrange** actions

**Rearrange** sorts by date, then time, while preserving original order when both are equal. Timeline mode is remembered per project.

## Structure planner

Choose **New → Structure page** in the project tree and select a Lore folder. Open the page in Lore and use **Add substructure** to nest a plan under any existing structure. Each structure has a name and its own 3-point or 7-point format. For example, a 3-point story can contain a 3-point saga with several 7-point arcs.

In **Edit**, add an optional Markdown summary and a Markdown description for each point. The editor shows how many point descriptions are complete. **View** displays each structure as a row of colored points, with substructures aligned beneath their parent. Select a point to edit its description or select the structure name to edit its summary. A hollow dot marks a point that still needs a description.

A structure page uses the `.structure.md` extension and lives in `lore/` or one of its subfolders. The document contains the top-level structure, its substructures, and their descriptions. Enable `read_structure` and `edit_structure` in an agent's configuration to let it work with the documents.

AI timeline edits rearrange events automatically. If the timeline is open when an AI tool changes it, the view refreshes.

## AI assistants

AI is optional. Normal writing, lore, timeline, Git, and PDF features do not require an API key.

### Configure an API key

You can provide a key in either of two ways.

Environment variable:

```text
STORYWRITER_OPENAI_APIKEY=your-key
```

Or choose **Add OpenAI key** in the Assistant panel. Storywriter encrypts the stored value through Electron's operating-system-backed secure-storage facility and writes only the encrypted value to its application-data directory.

The environment variable has priority. Do not commit API keys to a project, repository, agent JSON file, shell script, or screenshot.

### Create an agent

Use **+ → Agent** in the project tree. Select the new agent to edit:

- **Name:** display name in the Assistant selector.
- **System Prompt:** persistent role, behavior, and project instructions.
- **Model:** OpenAI model identifier available to your account.
- **Reasoning:** `none`, `low`, `medium`, `high`, `xhigh`, or `max`.
- **Tools:** explicit capabilities granted to the agent.

Example:

```json
{
  "name": "Lorekeeper",
  "systemPrompt": "Maintain established canon and distinguish revealed facts from author-only lore.",
  "model": "gpt-5.6-terra",
  "reasoning": "medium",
  "tools": ["list", "find", "read", "write_lore", "get_summary"]
}
```

The Assistant input remains disabled until an API key and agent are selected.

### Chat controls

- `Enter`: send message
- `Shift+Enter`: insert newline
- `Ctrl+Enter`: insert newline
- **+**: start a new conversation
- **◷**: browse saved conversations

Assistant responses render Markdown. Supported project links can be clicked to navigate.

### Automatic editor context

Every request contains the active project-relative file path. If document text is selected, that text is also included. Selected text is labeled as document content rather than an instruction.

The agent does not automatically receive the complete active file. It must have and use `read` or `get_summary` if it needs more content.

### Tools and permissions

Tools are granted per agent:

| Tool | Capability |
| --- | --- |
| `list` | List files and folders under `story/` or `lore/`. |
| `find` | Search literal text across story and lore files. |
| `read` | Read up to 500 requested lines exactly as stored, including blank lines and line endings; returns total line count. |
| `write_story` | Create chapters, or replace an entire existing chapter only with `overwrite: true`. |
| `write_lore` | Create lore pages, or replace an entire existing page only with `overwrite: true`. |
| `edit_story` | Replace exact text in an existing story chapter. Ambiguous matches fail unless `replace_all: true`. |
| `edit_lore` | Replace exact text in an existing lore page. Ambiguous matches fail unless `replace_all: true`. |
| `read_timeline` | Read timeline rows with row index, date, time, event, lore path, and a short row SHA event id. |
| `edit_timeline` | Add timeline events and remove timeline rows by event id, then sort the result. |
| `read_encounter` | List encounter paths and image filenames, or read one encounter including positions, properties, notes and pause times. |
| `edit_encounter` | Create encounters or apply changes to objects, images, duration, keyframes, properties, notes and pauses. |
| `read_structure` | Read all structure documents or a single document by path, including structure IDs and numbered point descriptions. |
| `edit_structure` | Create a structure document, add a substructure, update fields or points by ID, or remove a structure and its descendants. |
| `select_range` | Open a story/lore file and select an exact visible text occurrence. |
| `get_summary` | Generate or return a cached file summary. |
| `view_image` | Inspect an image under `assets/` and return a concise visual description. |

Write tools are constrained to their respective project folders. Story files created by AI must use `chapter_<number>.md` inside `story/` or one of its subfolders. File paths are validated against traversal outside the project. For targeted changes, the assistant must use an edit tool with exact `old_text` and `new_text`; the edit fails if the copied old text is missing or occurs more than once, unless it explicitly sets `replace_all`.

After a write tool runs, the project tree refreshes. If the changed file is open, the editor reloads it. Unsaved local changes are saved before sending a message, but you should still review and commit before broad AI editing tasks.

### Editing encounters with an agent

Enable **Read encounters and image lists** and **Create and edit encounters** on the agent. Read access alone is enough to review a scene. Editing an existing encounter requires the revision returned by a read. Image lists contain paths only. Grant `view_image` separately to inspect the artwork.

For example, ask “In the open encounter, move Mara to 60% across and 30% down at 4.5 seconds. Change her HP to 80 instantly and pause on a note that says ‘The shield fades.’ Keep everyone else unchanged.”

The editor pauses manual editing while the agent works. Each batch saves together and refreshes the open encounter. A stale revision or invalid change rejects the batch. Agent edits are saved directly and are outside the editor's undo history.

### Summaries

`get_summary` uses a faster OpenAI model and stores summaries under `.aiindex/summaries`. A checksum ties each cache entry to its source file; changed files are summarized again automatically.

### Data and cost considerations

Depending on the request and enabled tools, Storywriter sends the following to OpenAI:

- Agent system prompt, model, and reasoning configuration
- Your message and recent conversation history
- Active project-relative file path
- Selected text
- File contents read or summarized by tools
- Tool results required to complete the response

Requests use `store: false`, but OpenAI's handling of API data is governed by your OpenAI account and applicable API policies. API calls can incur charges. Storywriter does not calculate or cap spending.

AI responses may invent facts, damage prose, or make overly broad changes. Use narrow tool permissions, inspect diffs, and keep Git history.

## Conversation history

Conversations are saved as JSON files under `.aiindex/conversations` after a successful assistant response. They contain messages and agent metadata but not the API key.

The history dialog lists the most recently updated conversation first. You can open or remove conversations. Storywriter restores the remembered conversation when reopening the project and falls back to the most recently updated saved conversation if necessary.

Starting a new conversation clears the panel but does not delete older conversation files. Use the remove action in history to delete one.

Conversation history can contain project excerpts and sensitive prompts. Consider excluding `.aiindex/` from Git:

```gitignore
.aiindex/
```

## Git integration

Storywriter delegates to the `git` executable installed on the computer. It does not provide Git hosting, credentials, merge resolution, or repository initialization.

Initialize a repository from a terminal if needed:

```bash
cd /path/to/your/project
git init
git add .
git commit -m "Initial Storywriter project"
```

Built-in actions:

- **Pull:** runs `git pull --ff-only`. Diverged branches are not merged automatically.
- **Commit:** runs `git add --all` and commits every project change with the entered message—not only the active document.
- **Push:** runs `git push` using the configured branch, remote, and credentials.

Review `git status` and `git diff` externally when precise staging or conflict handling is needed.

Recommended project `.gitignore`:

```gitignore
.aiindex/
*.pdf
```

Whether to version conversations or exported PDFs is ultimately a project choice.

## PDF and EPUB export

Open **Export options** in the toolbar. The book title defaults to the project title. Use **Choose cover** to browse project images or **Import from computer** to copy an image into the project.

Choose **Add image** beside a chapter, select an image, then choose **End of chapter** or **After page**. In PDF, page 1 means the first printed page of that chapter. Images at the same position appear in list order. Covers and inserts fit without cropping and do not count toward page numbers.

Choose **Save options** to store settings in `.storywriter_project.json` without changing chapter Markdown. Choose **PDF** or **EPUB** in the toolbar to export with the saved options and select a filename.

Storywriter exports only numbered chapter files from `story/` and its subfolders in numeric order.

### EPUB

EPUB 3 readers reflow text to fit the screen and the reader’s font settings. Open the reader’s table of contents to jump to a chapter. **After page** uses manual page breaks in each chapter. For example, an image after page 2 appears at the second manual break. If the chapter has fewer breaks, the image appears at the end, before any **End of chapter** illustrations.

Use project assets for images so readers can display them offline. Import remote images and update their links before exporting. Storywriter converts SVG, WebP, and AVIF images to PNG for the book and keeps the originals in the project.

### PDF

The export uses:

- Project page format and margins
- Project font and base size
- Derived heading sizes
- 1.5 line height
- Justified body paragraphs
- Explicit page breaks
- A forced page break between chapters
- Page numbers
- A bookmark for each chapter in the PDF viewer’s outline or bookmarks panel

Lore, timeline, agents, AI conversations, and summaries are excluded.

For portable output, use bundled Literata. A system font may work on the current computer but be unavailable on another build machine.

## Project and application data

### Project data

Portable content belongs in the project folder:

- `.storywriter_project.json`: project identity, page settings, typography
- `story/`: chapters
- `lore/`: lore pages and categories
- `agents/`: AI agent configurations
- `TIMELINE.md`: timeline table
- `.aiindex/conversations/`: local conversation history
- `.aiindex/summaries/`: generated summary cache

### Machine-local application data

Recent projects, per-project workspace preferences, and encrypted credentials are stored in Electron's user-data directory. Typical locations are:

- Windows: `%APPDATA%\storywriter`
- macOS: `~/Library/Application Support/storywriter`
- Linux: `~/.config/storywriter`

Files include `settings.json` and, when configured through the UI, encrypted `credentials.json`. The actual location can vary with operating-system configuration.

## Backups and safe usage

Recommended practice:

1. Use one dedicated folder per novel.
2. Initialize Git before substantial work.
3. Commit before large imports, external edits, or AI write operations.
4. Push to a private remote or maintain another backup.
5. Close Storywriter before large filesystem reorganizations.
6. Avoid syncing and editing the same project concurrently on two machines.
7. Keep API keys out of the project folder.

Markdown makes recovery easier, but it does not prevent accidental deletion or unsupported-format loss.

## Troubleshooting

### Electron reports “Electron uninstall”

The installed Electron binary does not match the current environment or was not downloaded correctly.

1. Close Storywriter development processes.
2. Remove `node_modules`.
3. Run `npm install` or `npm ci` from the operating system that will run the app.
4. Do not reuse Windows dependencies from WSL or vice versa.

Do not patch files inside `node_modules`.

### The app opens to an empty or gray window

Run from a terminal and inspect the renderer/main-process error. For source builds, verify that `npm ci` and `npm run build` succeed. If switching operating systems, reinstall dependencies natively.

### A project folder is rejected

If `.storywriter_project.json` exists, verify that it is valid JSON with `schemaVersion: 1` and a non-empty title. Existing marked projects must contain `story/`, `lore/`, and `TIMELINE.md`; a missing `agents/` directory is recreated.

### A page flickers or the scrollbar changes size

Switch to another document and back, then restart Storywriter if necessary. Unusually structured or unsupported Markdown can destabilize the community pagination engine. Preserve the source file and report a minimal example when possible.

### A newly installed font is listed but not rendered

Restart Storywriter after installing the font. Some fonts expose family or face names differently across operating systems. Use Literata to confirm that bundled-font rendering works.

### Git actions fail

Verify from a terminal that:

- `git --version` works.
- The project is a Git repository.
- User name/email are configured for commits.
- A remote and upstream branch exist for pull/push.
- Authentication works without an interactive prompt Storywriter cannot display.

### The Assistant input is disabled

Both an API key and a selected agent are required. If the key exists, create or select an agent and ensure its JSON is valid.

### An OpenAI request fails

Check the model name, account access, API-key validity, network connection, and account limits. Tool-enabled requests can take longer and may perform several model/tool steps.

### macOS will not open the application

Current releases are unsigned. Use macOS's explicit open/allow flow only after verifying that you trust the downloaded artifact. There is currently no notarized build.

## Known limitations

- No DOCX export.
- No automatic updater.
- Unsigned macOS releases.
- Limited Markdown subset in the paginated editor.
- Interactive and PDF layout engines can produce slightly different line breaks.
- No collaborative editing, file locking, or merge-conflict interface.
- No in-app Git status, diff, branch, remote, or selective staging UI.
- No AI streaming response display.
- Conversation history is project-local but has no search or export UI.
- API usage and cost are not estimated in the application.
- AI edits are not automatically reviewed or reverted.
