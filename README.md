# ROOM / Audio Lab

A small, runnable Web Audio experiment about **channel layout and bypass invariance**.

When a mono dry path becomes stereo after passing through a bypassed insert,
`StereoPannerNode` can apply a different panning rule. The insert can have unity
gain and still change the level. This lab makes that difference visible and
tests a simple contract: establish stereo before the routes diverge.

**[Try the full ROOM application](https://studio-daw-anthony-farah.pages.dev/studio/)** ·
**[Anthony Farah's portfolio](https://anthony-farah.pages.dev/)**

## Run locally

Use Node.js 20 or later. There are no package dependencies and no install step.

```sh
npm start
```

Open **http://127.0.0.1:4173**. To use another port:

```sh
node scripts/serve.mjs --port 4174
```

The local server binds to `127.0.0.1`. The page generates signals in your browser;
it makes no model/API calls, fetches no sample packs, and uploads nothing.
Rendering is silent. Audible playback requires pressing a Play button and uses
a gain of 0.12. Your hardware or browser may resample audition playback; the
measurements come from the requested offline sample rate.

## Reproduce the issue

1. Choose **Mono tone**, **48,000 Hz**, and **Center** pan.
2. Run the comparison. In **Implicit channels**, the bypass route should differ
   from the no-insert reference by about **+3.01 dB** at center.
3. Inspect **Explicit stereo**. Both routes should match within an absolute
   sample tolerance of **1e-5** in both output channels.
4. Try distinct stereo, isolated left/right channels, an impulse, and silence.
   A bug control that only used silence could pass for the wrong reason.

The graphs are real `OfflineAudioContext` renders, not prerecorded charts or
hand-calculated replacements for browser audio behavior. Metrics examine every
sample of the 400 ms render; the waveform view shows its first 20 ms.

## The two experiments

| Graph | Reference route | Bypassed-insert route |
|---|---|---|
| Implicit channels | Source → panner → output | Source → explicit-stereo unity-gain adapter → panner → output |
| Explicit stereo | Source → explicit-stereo boundary → panner → output | Source → explicit-stereo boundary → explicit-stereo unity-gain adapter → panner → output |

The adapter intentionally models a bypassed insert that retains a two-channel
layout. It does not emulate a reverb, compressor, or other actual ROOM effect.

For a centered mono signal, equal-power panning sends approximately `0.707 ×`
the signal to each channel. A dual-mono stereo input at center keeps each
channel at `1 ×`. Their ratio is `sqrt(2)`, or about `3.01 dB`. No gain parameter
needs to change for this difference to appear.

The explicit boundary chooses **stereo as the input contract**. It does not
try to recover the previous mono route's loudness. It makes the direct and
bypassed routes consistent within the selected contract. There is no loudness
normalization, time alignment, or silent channel-dropping in the comparison.

## Verification

### Pure JavaScript checks

```sh
npm test
```

Node's built-in test runner checks signal fixtures and metric contracts:
right-channel-only differences, gain changes, sample shifts, finite values,
silence, input shape validation, and deterministic independent buffers.
These tests do **not** substitute for browser audio tests.

### Actual browser audio checks

Open **http://127.0.0.1:4173/tests/browser.html** and select **Run checks**, or
use the button on the main page. The detailed runner publishes the measured
results as JSON in the page.

The suite covers:

- Six synthetic fixtures at 44.1 kHz and 48 kHz, with left, center, and right pan.
- Both channels of the complete offline output.
- A regression control that must detect the mono-layout mismatch.
- Nonzero-output assertions, so a disconnected graph cannot pass by producing silence.
- Existing-stereo preservation, silent-channel isolation, and impulse amplitude/alignment.
- The expected center-pan difference as an independent mathematical check.

Results are specific to the browser that runs them. Passing this focused suite
does not establish that every browser, every effect, or all of ROOM is correct.

### Automated verification

[GitHub Actions](https://github.com/anthony-maurice-farah/room-audio-lab/actions/workflows/verify.yml)
runs the Node tests and the actual browser suite in Google Chrome, including
desktop and mobile interface checks. Each run records measured JSON results
and screenshots as artifacts retained for seven days. Inspect the run status
and its commit before treating it as verification of a particular revision.

The optional automation driver is `scripts/browser_qa.py`. It requires Python,
`playwright==1.66.0`, and an installed Google Chrome. These are verification
tools only; the application itself needs no package installation or API keys.

## Read the implementation

| File | Responsibility |
|---|---|
| `src/audio.js` | Constructs independent Web Audio graphs and performs user-initiated audition playback |
| `src/fixtures.js` | Generates deterministic mono, stereo, isolated-channel, impulse, and silence signals |
| `src/metrics.js` | Validates and compares complete rendered arrays without modifying them |
| `src/suite.js` | Runs the browser regression suite and the known-failing control |
| `src/plot.js` | Draws measured waveforms and their difference |
| `app.js` | Connects controls, results, playback, and accessibility status messages |
| `tests/` | Node unit checks and an inspectable browser runner |

## Scope and provenance

This is an **independently written illustrative reproduction**, inspired by a
channel-routing regression encountered in ROOM. It was prepared with AI
assistance. It is not extracted production-engine source and does not include
ROOM's private repository history, implementation, recordings, sessions, or
licensed media.

The experiment tests a static graph's channel contract. It does not test live
effect switching, crossfades, plugin latency compensation, tails, multichannel
surround, device drivers, or production performance. The input signals are
synthetic. No third-party audio assets are bundled.

For the underlying behavior, see the W3C Web Audio specification sections on
[StereoPannerNode](https://www.w3.org/TR/webaudio/#stereopannernode) and
[AudioNode channel configuration](https://www.w3.org/TR/webaudio/#AudioNode).

## Publication and reuse

The production ROOM repository is separate. Public visibility allows people to
view and clone this small lab; it cannot technically prevent copying. No
open-source reuse license has been granted. See [COPYRIGHT.md](COPYRIGHT.md).
