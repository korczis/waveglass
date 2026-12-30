// What has to be tried in a real browser before a change lands (rule project.every-control-tested).
// The controls are never listed here: test/ui-probe.js finds them in the running pages. This says
// what counts as a control, which gesture proves it, and what tells two controls apart.
#{
  // the first kind whose selector matches is the control's; `proof` is any one of these events.
  // `set` kinds are changed by the browser's own picker, which a test sets without the mouse
  kinds: [
    // a link a script puts straight into the body to save a file, presses and takes away: no reader ever sees it
    #{ kind: "link",   selector: "a[href]:not(body > a[download][href^='blob:'])", proof: ["click"] },
    #{ kind: "choice", selector: "input[type=checkbox], input[type=radio]",      proof: ["click", "change"] },
    #{ kind: "slider", selector: "input[type=range]",                            proof: ["input", "change", "keydown"], set: true },
    #{ kind: "picker", selector: "select, input[type=file], input[type=color]",  proof: ["change", "input"], set: true },
    #{ kind: "field",  selector: "input:not([type=hidden]), textarea",           proof: ["input", "change", "keydown"] },
    #{ kind: "button", selector: "button, summary, [role=button], [role=tab], [role=option], [role=menuitem]", proof: ["click"] },
    #{ kind: "form",   selector: "form",                                         proof: ["submit"] },
  ],
  // an attribute whose every value is a control of its own; any other data-* names one control a list repeats
  each: [],
  // what names one row of a list, or one place of a form that stands in several: its controls are the same there
  rows: ["data-radio", "data-of"],
  // a list one piece of code writes on every page, for a moment and with whatever it found: its links
  // are one control, whichever page they stand on and wherever they lead
  lists: ["#entity-search-results"],
  // what a library draws, once for every operation and with ids it makes anew at each load: a control is named
  // there by its tag and its first class, `plain` ones left out. Swagger UI, in the page of the API
  drawn: [#{ within: "[data-explorer]", plain: ["btn"] }],
  // a control, address parameter or page that cannot be tried says why; one that is tried must leave
  untried: #{},
}
