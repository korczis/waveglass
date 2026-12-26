/-! The time limits of one call, from the page through the gate and the rendezvous to the radio's side.
Each part keeps its own limit; these are the relations between them. In whole seconds, and the numbers
are those of the code: test/budget.test.mjs reads both and compares them. What it assumes: every part
ends within its limit, and the ways between the machines take less than the room that is left. -/
namespace Waveglass.Budget

def relayKey : Nat := 5      -- server/remote.py RELAY_WAIT_S
def stun : Nat := 2          -- server/remote.py STUN_S
def relayTry : Nat := 2      -- server/remote.py RELAY_TRY_S
def connect : Nat := 14      -- server/remote.py CONNECT_S
def answer : Nat := 20       -- native/server/rendezvous.rs, Times' answer
def gateCall : Nat := 24     -- native/server/gate.rs call
def pageOpen : Nat := 12     -- src/remote.js OPEN_MS
def pageCall : Nat := 30     -- src/remote.js CALL_MS

/-- What the radio's side takes to answer: a credential, then the public address and the relay, which
are asked at the same time, the relay twice at most. -/
def answering (key outside first second : Nat) : Nat := key + max outside (first + second)

/-- An answer is always there half the rendezvous' time before it gives the caller up, however slow
each service is: none is made for a page that has been told there is no answer. -/
theorem answered_in_time (k p a b : Nat) (hk : k ≤ relayKey) (hp : p ≤ stun) (ha : a ≤ relayTry)
    (hb : b ≤ relayTry) : answering k p a b + 10 ≤ answer := by
  simp only [relayKey, stun, relayTry] at hk hp ha hb
  simp only [answering, answer]
  omega

/-- A public address that never comes delays an answer no longer than the relay may. -/
theorem silent_stun_costs_nothing_more (k p a b : Nat) (hp : p ≤ stun) (h : stun ≤ a + b) :
    answering k p a b = answering k 0 a b := by
  unfold answering
  omega

/-- Each waits longer than the one behind it, so a refusal arrives in the words of who refused. -/
theorem each_outlasts_the_next : answer < gateCall ∧ gateCall < pageCall := by decide

/-- The radio keeps a place until the page has given up, and no more than two seconds after. -/
theorem no_place_is_kept_for_nobody : pageOpen < connect ∧ connect ≤ pageOpen + 2 := by decide

end Waveglass.Budget
