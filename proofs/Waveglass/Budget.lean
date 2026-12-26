/-! The time limits of one call, from the page through the gate and the rendezvous to the radio's side.
Each part keeps its own limit; these are the relations between them. In whole seconds, and the numbers
are those of the code: test/budget.test.mjs reads both and compares them. What it assumes: every part
ends within its limit, and the ways between the machines take less than the room that is left. -/
namespace Waveglass.Budget

def relayKey : Nat := 5      -- native/server/remote.rs relay
def stun : Nat := 2          -- native/server/remote.rs stun
def gather : Nat := 4        -- native/server/remote.rs gather
def connect : Nat := 14      -- native/server/remote.rs connect
def answer : Nat := 20       -- native/server/rendezvous.rs answer
def gateCall : Nat := 24     -- native/server/gate.rs call
def pageOpen : Nat := 12     -- src/remote.js OPEN_MS
def pageCall : Nat := 30     -- src/remote.js CALL_MS

/-- What the radio's side takes to answer: a credential, then the public address and the relay, which
are asked at the same time (`enough` in native/server/remote.rs). -/
def answering (key outside relay : Nat) : Nat := key + max outside relay

/-- An answer is always there half the rendezvous' time before it gives the caller up, however slow
each service is: none is made for a page that has been told there is no answer. -/
theorem answered_in_time (k p r : Nat) (hk : k ≤ relayKey) (hp : p ≤ stun) (hr : r ≤ gather) :
    answering k p r + 10 ≤ answer := by
  simp only [relayKey, stun, gather] at hk hp hr
  simp only [answering, answer]
  omega

/-- A public address that never comes delays an answer no longer than the relay may. -/
theorem silent_stun_costs_nothing_more (k p r : Nat) (h : p ≤ r) :
    answering k p r = answering k 0 r := by
  unfold answering
  omega

/-- Each waits longer than the one behind it, so a refusal arrives in the words of who refused. -/
theorem each_outlasts_the_next : answer < gateCall ∧ gateCall < pageCall := by decide

/-- The radio keeps a place until the page has given up, and no more than two seconds after. -/
theorem no_place_is_kept_for_nobody : pageOpen < connect ∧ connect ≤ pageOpen + 2 := by decide

end Waveglass.Budget
