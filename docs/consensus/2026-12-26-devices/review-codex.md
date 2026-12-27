## A. Choosing

Use one **Devices** list, grouped by relationship to the page, in this order: **Connected**, **Available here**, **Over the internet**. Put the current spectrum source first, keep the simulator permanently available, and merge permitted USB and serial devices into the list alongside discovered and saved devices. Each row has a device icon, registry name, connection method, capability summary and state, with a separate **Spectrum source** badge where applicable. Clicking a receiver connects it and makes it the source after success, while clicking an operate-only device connects it and opens its controls without disturbing reception. Keep disconnect in the row’s overflow menu.

## B. Add a device

Open a second view in the same panel, with Back and four choices in order: **USB device**, **Serial port**, **Network address**, **Internet directory**. The first two buttons directly invoke their respective browser choosers on that click, with supporting text explaining what the browser will ask the user to select. Network address opens a field and Connect, while the directory opens a searchable list. Ask for a key only after selecting a device that requires one.

## C. States

Give each device exactly one connection state, rendered by the same component in its row, pane header and, for the current source, top bar. Use **Available** (neutral hollow circle), **Disconnected** (neutral broken link), **Connecting** and **Reconnecting** (blue spinner), **Connected** (green checked circle), and **Disconnecting** (neutral spinner). Add **Key required** (amber lock), **Busy** (amber clock), **Unavailable** (neutral slashed circle) and **Failed** (red warning triangle). Always accompany the shape with the word, using semantic colour tokens. Spectrum source is an independent role, so a reconnecting source retains its badge but never its green check, and two devices never carry that badge simultaneously.

## D. Failure and recovery

Put the reason immediately below the affected row and repeat it in that device’s pane, with a specific next action such as **Retry**, **Enter key**, **Choose port again** or **Edit address**. During automatic reconnection show the next retry countdown and **Stop retrying**. If switching fails, keep the previous receiver running. If the running source fails, freeze and visibly dim the last spectrum and waterfall, mark them **Reception interrupted** with the last update time, silence audio and preserve tuning and settings.

## E. Parameters

Show ordinary controls grouped by purpose, with **Advanced** collapsed within each group and guest restrictions enforced by the device service as well as the renderer. Apply reversible, inexpensive changes live, throttling sliders, and batch changes that restart reception behind one **Apply** and **Cancel**. Extend the descriptors with application mode, risk and choice values because the supplied schema cannot express these decisions reliably. Show the current numeric value and unit beside each slider, allow direct entry, enforce minimum, maximum and step, and provide per-control reset plus **Restore group defaults**. Separate risky actions such as transmission or file deletion and require explicit confirmation describing the consequence.

## F. Rail and pane

Use **Tune, Memories, Devices, Sound, About**, removing both Radio and Flipper. The top-bar source button opens the chooser, while Devices opens the last inspected device, initially the spectrum source. Its pane starts with a connected-device switcher and source badge, followed by capability-driven sections for reception settings, screen, buttons, files and other supported operations. Switching the inspected device leaves reception alone, with an explicit **Use for spectrum** action for another connected receiver. On a phone use the same five bottom destinations and a nearly full-height drawer with the switcher pinned above scrolling content.

## G. Five changes to the left pane

1. **Recover space.** Move the permanent project/API footer into About and let the active pane use the full height.
2. **Clarify hierarchy.** Give the pane a proper title, distinct section headings and more separation between groups.
3. **Strengthen selection.** Give the active band a tinted background, a leading check and stronger text, replacing the faint grey pill.
4. **Align signals.** Use consistent columns for station, frequency, level and meter, with tabular numerals and a common meter scale.
5. **Simplify settings.** Align labels and values, move long explanations into expandable help, and reserve the solid primary button for the main pending action.

## H. Standards and judgement

WCAG 2.2 **1.4.1 Use of Color** requires another visual means of conveying information, supporting C and G, while **4.1.3 Status Messages** requires qualifying status messages to be programmatically determinable without receiving focus. **3.3.1 Error Identification** and **3.3.3 Error Suggestion** support identifying detected input errors in text and suggesting known corrections where appropriate. The WAI-ARIA APG **Disclosure** and **Dialog (Modal)** patterns guide expandable sections and modal chooser keyboard and focus behaviour respectively. ISO 9241-110:2020 **self-descriptiveness**, **controllability** and **use error robustness**, and Nielsen’s **Visibility of system status**, **User control and freedom**, and **Help users recognize, diagnose, and recover from errors** support the interaction principles. The grouping, order, wording, colours, state model, application policy and layout are **my judgement**.

## I. Strongest objection

The same device row can mean either change reception or open controls, and a multifunction receiver makes that distinction particularly hard to predict. An accidental source switch can interrupt something the user was recording or monitoring. I would therefore label the row’s primary action **Use for spectrum** or **Open controls** explicitly and offer both actions on multifunction devices, accepting the extra visual weight.