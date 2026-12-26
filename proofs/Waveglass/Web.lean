/-! Who gets past the door of native/server/web.rs: `Web::route` before it asks the radio, and `Own::answer`
before it tunes. -/
namespace Waveglass.Web

inductive Method | get | post | options | other
  deriving DecidableEq

/-- What a request says of itself, and what the server makes of it. -/
structure Asked where
  method : Method
  tune : Bool      -- its path is /api/tune
  site : Bool      -- it names the site its page is of, as every browser does
  named : Bool     -- the owner named that site in --origins
  own : Bool       -- the page is this server's own
  token : Bool     -- it carries the owner's token

/-- Past the door. -/
def enters (a : Asked) : Bool :=
  match a.method with
  | .get => true
  | .post => a.tune && (!a.site || a.named || a.own)
  | .options => a.named
  | .other => false

/-- It moves the radio. `guarded`: the owner set a token. -/
def tunes (guarded : Bool) (a : Asked) : Bool :=
  a.method = .post && a.tune && enters a && (!guarded || a.token)

/-- A page of a site nobody named moves no radio, whatever else it sends, the token included. -/
theorem a_strangers_page_never_tunes (g : Bool) (a : Asked) (s : a.site = true) (n : a.named = false) (o : a.own = false) :
    tunes g a = false := by simp [tunes, enters]; intro m t; simp [m, s, n, o]

/-- Where the owner set a token, nothing moves the radio without it, not even a named site. -/
theorem nothing_tunes_without_the_token (a : Asked) (h : a.token = false) : tunes true a = false := by simp [tunes, h]

/-- Reading moves nothing. -/
theorem only_a_post_to_tune_tunes (g : Bool) (a : Asked) (h : tunes g a = true) : a.method = .post ∧ a.tune = true := by
  simp [tunes] at h; exact h.1.1

/-- A program, which names no site, tunes with the token. -/
theorem a_program_tunes (g : Bool) (a : Asked) (m : a.method = .post) (t : a.tune = true) (s : a.site = false) (k : a.token = true) :
    tunes g a = true := by simp [tunes, enters, m, t, s, k]

end Waveglass.Web
