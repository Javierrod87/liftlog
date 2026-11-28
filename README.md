# LiftLog

Personal workout tracker PWA. It works fully offline on the phone. Supabase is optional: it adds cloud backup and the Apple Watch calorie link.

## 1. Supabase (5 min)
1. Open an existing personal Supabase project (all tables are prefixed `wk_`, so they won't collide), or create a new one.
2. SQL Editor → paste `schema.sql` → Run.
3. Authentication → Users → **Add user** (your email and a password, with "auto confirm" on).
4. Project Settings → API → copy the **Project URL** and the **anon public** key into `config.js`.

## 2. Deploy to GitHub Pages
Run these from this folder in PowerShell (with `gh` logged in to the LJL account):

```powershell
git init
git add .
git commit -m "LiftLog v1"
gh repo create liftlog --public --source . --push
gh api -X POST "repos/{owner}/liftlog/pages" -f "source[branch]=main" -f "source[path]=/"
```

The app goes live at `https://<account>.github.io/liftlog/` within about a minute.

To deploy updates later: bump `VERSION` in `sw.js`, then run:

```powershell
git add .
git commit -m "update"
git push
```

## 3. Phone
1. Open the URL in **Safari** → Share → **Add to Home Screen**. Always open the app from that icon.
2. Settings → Cloud backup → sign in.
3. Settings → Apple Watch calories → **Generate token**, then build the Shortcut using the steps shown on that screen.

## How a workout goes
- Start the plan on the phone, and start **Traditional Strength Training** on the watch.
- Weight and reps are pre-filled from your last session (grey numbers). Tap ✓ to accept them, or type over them first. Every ✓ starts the rest timer.
- When you hit the top of the rep range on every set, the app tells you to add weight (5 lb upper, 10 lb lower; set the jump in Settings).
- Finish → **Pull from Apple Watch** → the Shortcut runs → swipe back. Calories attach to the workout.

## Notes
- Data lives in the phone's storage and is backed up to Supabase about 2 seconds after each change, and whenever the app is closed.
- Settings → Export backup saves a JSON copy at any time.
- iPhone web apps can't vibrate the watch. The rest timer beeps (unless the phone is on silent) and flashes red.
