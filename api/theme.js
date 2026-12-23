// Vercel Serverless Function — 1-Click Live Accent Switcher
// If GITHUB_PAT is configured in Vercel Env Vars, triggers theme-switch.yml and redirects right back to GitHub.
// Otherwise redirects gracefully to the pre-filled GitHub Issue trigger (zero error ever).

const GH_USER = "ShadowGrey000";
const VALID = new Set(["cyan", "red", "green", "purple", "amber"]);

export default async function handler(req, res) {
  const accent = String(req.query?.set || "cyan").toLowerCase();
  if (!VALID.has(accent)) {
    res.redirect(302, `https://github.com/${GH_USER}`);
    return;
  }

  const pat = process.env.GITHUB_PAT;
  if (pat) {
    try {
      await fetch(
        `https://api.github.com/repos/${GH_USER}/${GH_USER}/actions/workflows/theme-switch.yml/dispatches`,
        {
          method: "POST",
          headers: {
            Accept: "application/vnd.github+json",
            Authorization: `Bearer ${pat}`,
            "User-Agent": "ShadowGrey000-system24-switcher",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ ref: "main", inputs: { accent } }),
        }
      );
      res.redirect(302, `https://github.com/${GH_USER}`);
      return;
    } catch {
      // fall through to issue trigger
    }
  }

  const issueUrl = `https://github.com/${GH_USER}/${GH_USER}/issues/new?title=theme:${accent}&body=Click+%22Create%22+to+switch+${GH_USER}%27s+system24+profile+accent+to+${accent}+%28updates+automatically+in+~15s%29.`;
  res.redirect(302, issueUrl);
}
