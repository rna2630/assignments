# Class website

A timetable and assignments site for batches A1, A2 and A3. It runs entirely on
GitHub Pages: plain HTML, CSS and JavaScript, with no server and no build step.

## Set it up (once)

### 1. Put the files on GitHub

1. On GitHub, create a new **public** repository, for example `class-site`.
   (Free accounts need a public repository to use GitHub Pages.)
2. In the empty repository, choose **uploading an existing file**.
3. Open this folder, select everything inside it, drag it into the browser and
   press **Commit changes**. `index.html` must sit at the top level of the
   repository, not inside another folder.

### 2. Turn on GitHub Pages

1. Go to the repository's **Settings → Pages**.
2. Under **Source**, choose **Deploy from a branch**.
3. Choose the branch `main` and the folder `/ (root)`, then **Save**.

After a minute or two the site is live at `https://YOUR-NAME.github.io/class-site/`.

### 3. Create your admin token

1. Sign in with the GitHub account that owns the repository, then open
   **Settings → Developer settings → Personal access tokens → Fine-grained tokens**
   and choose **Generate new token**.
2. Give it a name and an expiry date, such as the end of term.
3. **Repository access:** choose **Only select repositories** and pick this one.
4. **Permissions:** add the repository permission **Contents** and set it to
   **Read and write**. Nothing else is needed.
5. Generate the token and copy it. GitHub shows it only once, so keep it in a
   password manager.

### 4. Log in

Open `https://YOUR-NAME.github.io/class-site/admin.html`, paste the token and log in.
Upload the three timetable images, then add your first assignment.

## Everyday use

- Every change you make on the admin page is saved as a commit, and appears on
  the student page after a minute or so.
- Timetables look best at 1920×1080. Every file can be up to 25 MB.
- Students see **View** for PDFs, images and text files. Word, PowerPoint, Excel
  and ZIP files only get **Download**, because browsers can't display them.
- An assignment stays under Pending through its due date, then moves to Past.

## Keeping it safe

- **Everything on the site is public**, including uploaded files. Don't upload
  marks, phone numbers or anything else private.
- Deleting an assignment removes it from the site, but the file stays in the
  repository's commit history.
- Never share the token or put it in any file here. Anyone who has it can change
  the repository. If it leaks, delete it in GitHub's token settings and make a new one.
- The token is kept in `sessionStorage` for that browser tab only. Log out when
  you finish, especially on a shared computer.
- All your `YOUR-NAME.github.io` sites count as one website to the browser, so
  only publish code you trust under the same account.

## Changing things

| What | Where |
| --- | --- |
| Class name shown at the top | `className` in `js/config.js` |
| Batches | `batches` in `js/config.js` |
| Custom domain | set `owner` and `repo` in `js/config.js` |
| Colours | the top of `css/style.css` |

## If something goes wrong

- **The site shows a 404:** check that Pages is on and `index.html` is at the top level.
- **"This token can't write to the repository":** the token needs this repository
  selected and Contents set to Read and write.
- **"GitHub didn't accept this token":** it has probably expired. Make a new one.
- **A change hasn't appeared:** wait a couple of minutes and refresh, then look at
  the repository's **Actions** tab to see whether publishing failed.
- **Opening `index.html` by double-clicking doesn't work:** browsers block this kind
  of page from loading its files off the disk. Use the GitHub Pages address.
