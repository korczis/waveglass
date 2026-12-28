/* SoapySDR's C interface with a device made up for the tests: it writes down what it is told, and
 * fails where the arguments say so (fail=make, stream, start or rate). */
#include <math.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
typedef struct { size_t size; char **keys; char **vals; } Kwargs;
static char said[8192], fail[32];
static int reads, left; /* left: of a buffer read in part, kept over a stop as SoapyHackRF keeps it */
static void say(const char *what, const char *more, double n) {
    size_t at = strlen(said);
    snprintf(said + at, sizeof said - at, "%s %s %.0f\n", what, more, n);
}
#ifdef RING
/* The buffers of SoapyHackRF 0.3.6, counted as HackRF_Streaming.cpp counts them, with the samples numbered: a start
 * sets the count to 0 and keeps the buffer half read, giving that one back lowers the count, and a read waits for
 * the radio only when the count is exactly 0. */
#define BUFFERS 4
#define LENGTH 512
static float ring[BUFFERS][LENGTH], number;
static unsigned head, count;
static int half = -1, offset;
static void arrives(void) {
    float *to = ring[(head + count) % BUFFERS];
    for (int i = 0; i < LENGTH; i++) to[i] = ++number;
    if (count == BUFFERS) head = (head + 1) % BUFFERS; else count++;
}
static int ring_read(float *to, size_t n, long wait) {
    if (half < 0) {
        if (count == 0 && !wait) return -1;
        if (count == 0) arrives();
        half = head, offset = 0;
        head = (head + 1) % BUFFERS;
    }
    if (n > LENGTH - offset) n = LENGTH - offset;
    for (size_t i = 0; i < n; i++) to[2 * i] = ring[half][offset + i], to[2 * i + 1] = 0;
    offset += n;
    if (offset == LENGTH) half = -1, count--;
    return (int)n;
}
#endif
#ifndef ABI
#define ABI "0.8"
#endif
const char *SoapySDR_getABIVersion(void) { return ABI; }
#ifndef BARE
const char *SoapySDR_errToStr(int code) { return code == -5 ? "NOT_SUPPORTED" : "UNKNOWN"; }
const char *SoapySDRDevice_lastError(void) { return "no such device"; }
const char *fake_said(void) { return said; }
void fake_clear(void) { said[0] = 0; reads = 0; }
Kwargs *SoapySDRDevice_enumerateStrArgs(const char *args, size_t *n) {
    *n = 0;
    if (strstr(args, "driver=none")) return NULL;
#ifdef MANY
    static char *k[] = {"driver", "label", "serial", "tuner"};
    static char *v[][4] = {{"hackrf", "HackRF One", "0001"}, {"rtlsdr", "Dongle", "77", "R820T"}, {"audio", "A microphone"}};
    Kwargs *all = calloc(3, sizeof *all);
    for (int i = 0; i < 3; i++) all[i] = (Kwargs){i == 0 ? 3 : i == 1 ? 4 : 2, k, v[i]};
    *n = 3;
    return all;
#endif
    static char *keys[] = {"driver", "label", "serial", "secret"};
    static char *vals[] = {"fake", "Fake :: 1", "0001", "x"};
    Kwargs *list = calloc(2, sizeof *list);
    for (int i = 0; i < 2; i++) list[i] = (Kwargs){i ? 1 : 4, keys, vals};
    *n = 2;
    return list;
}
void SoapySDRKwargsList_clear(Kwargs *list, size_t n) { say("forget", "", n); free(list); }
void *SoapySDRDevice_makeStrArgs(const char *args) {
    const char *f = strstr(args, "fail=");
    snprintf(fail, sizeof fail, "%s", f ? f + 5 : "");
    say("make", args, 0);
    return strcmp(fail, "make") ? (void *)said : NULL;
}
static int unless(const char *what) { return strcmp(fail, what) ? 0 : -5; }
int SoapySDRDevice_unmake(void *d) { say("unmake", "", 0); return 0; }
int SoapySDRDevice_setSampleRate(void *d, int dir, size_t ch, double r) { say("rate", "", r); return unless("rate"); }
int SoapySDRDevice_setBandwidth(void *d, int dir, size_t ch, double b) { say("bandwidth", "", b); return 0; }
int SoapySDRDevice_setFrequency(void *d, int dir, size_t ch, double f, const Kwargs *a) { say("freq", "", f); return 0; }
int SoapySDRDevice_setGainMode(void *d, int dir, size_t ch, bool on) { say("automatic", "", on); return 0; }
int SoapySDRDevice_setGainElement(void *d, int dir, size_t ch, const char *e, double v) { say("gain", e, v); return 0; }
int SoapySDRDevice_writeSetting(void *d, const char *k, const char *v) { say(k, v, 0); return 0; }
void *SoapySDRDevice_setupStream(void *d, int dir, const char *f, const size_t *ch, size_t n, const Kwargs *a) {
    say("stream", f, dir);
    return strcmp(fail, "stream") ? (void *)fail : NULL;
}
size_t SoapySDRDevice_getStreamMTU(void *d, void *s) { return 131072; }
int SoapySDRDevice_closeStream(void *d, void *s) { say("close", "", 0); left = 0;
#ifdef RING
    half = -1, count = head = 0;
#endif
    return 0; }
int SoapySDRDevice_activateStream(void *d, void *s, int f, long long t, size_t n) { say("start", "", 0); if (left) say("old samples", "", left);
#ifdef RING
    count = head = 0;
#endif
    return unless("start"); }
int SoapySDRDevice_deactivateStream(void *d, void *s, int f, long long t) { say("stop", "", 0); return 0; }
/* a quarter turn a sample; every fourth read nothing comes, and every fifth some are lost. With STEADY nothing
 * is, and all that is asked for comes, at 2.4 MS/s: a page's test needs whole blocks (test/bridges.cjs) */
int SoapySDRDevice_readStream(void *d, void *s, void *const *to, size_t n, int *f, long long *t, long wait) {
#ifdef RING
    return ring_read(to[0], n, wait);
#endif
#ifdef STEADY
    usleep(n * 10 / 24);
#else
    int k = reads++;
    if (k % 5 == 3) return -1;
    if (k % 5 == 4) return -4;
    if (n > 512) n = 512;
#endif
    left = 512;
    float *x = to[0];
    for (size_t i = 0; i < n; i++) { x[2 * i] = cosf(i * 1.5707963f); x[2 * i + 1] = sinf(i * 1.5707963f); }
    return (int)n;
}
#endif
