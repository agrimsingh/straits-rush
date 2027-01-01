/* Sample-rate kernels for the music toolchain, loaded through ctypes by dsp.py. */
#include <math.h>
#include <stdlib.h>

static inline unsigned rnd(unsigned *s) { *s = *s * 1664525u + 1013904223u; return *s; }
static inline float frnd(unsigned *s) { return (rnd(s) >> 8) * (1.0f / 16777216.0f); }

static inline float blep(float t, float dt) {
    if (t < dt) { t /= dt; return t + t - t * t - 1.0f; }
    if (t > 1.0f - dt) { t = (t - 1.0f) / dt; return t * t + t + t - 1.0f; }
    return 0.0f;
}

/* shape: 0 saw, 1 pulse, 2 triangle, 3 sine. Adds into out. */
void osc(float *out, const float *freq, int n, float sr, int shape, float pw, float pwm, float gain, float phase) {
    float ph = phase;
    for (int i = 0; i < n; i++) {
        float dt = freq[i] / sr;
        if (dt > 0.45f) dt = 0.45f;
        float w = pw + pwm * sinf(i / sr * 2.1f + phase * 6.28f);
        float v;
        switch (shape) {
        case 0: v = 2.0f * ph - 1.0f - blep(ph, dt); break;
        case 1: {
            float p2 = ph + (1.0f - w); if (p2 >= 1.0f) p2 -= 1.0f;
            v = (ph < w ? 1.0f : -1.0f) + blep(ph, dt) - blep(p2, dt);
            v -= (2.0f * w - 1.0f);
            break;
        }
        case 2: v = 4.0f * fabsf(ph - 0.5f) - 1.0f; break;
        default: v = sinf(6.2831853f * ph);
        }
        out[i] += v * gain;
        ph += dt; if (ph >= 1.0f) ph -= floorf(ph);
    }
}

/* Zero-delay state variable filter. mode 0 lp, 1 bp, 2 hp. Stages 1 or 2. */
void svf(float *x, const float *fc, int n, float sr, float res, int mode, int stages) {
    float k = 2.0f - 1.9f * res;
    for (int st = 0; st < stages; st++) {
        float ic1 = 0, ic2 = 0, a1 = 0, a2 = 0, a3 = 0;
        float kk = (stages == 2 && st == 0) ? 1.6f : k;
        for (int i = 0; i < n; i++) {
            if ((i & 7) == 0) {
                float f = fc[i];
                if (f < 20) f = 20;
                if (f > sr * 0.42f) f = sr * 0.42f;
                float g = tanf(3.14159265f * f / sr);
                a1 = 1.0f / (1.0f + g * (g + kk)); a2 = g * a1; a3 = g * a2;
            }
            float v0 = x[i];
            float v3 = v0 - ic2;
            float v1 = a1 * ic1 + a2 * v3;
            float v2 = ic2 + a2 * ic1 + a3 * v3;
            ic1 = 2.0f * v1 - ic1; ic2 = 2.0f * v2 - ic2;
            if (fabsf(ic1) > 4) ic1 = ic1 > 0 ? 4 + tanhf(ic1 - 4) : -4 + tanhf(ic1 + 4);
            x[i] = mode == 0 ? v2 : mode == 1 ? v1 * kk : v0 - kk * v1 - v2;
        }
    }
}

/* Cubic interpolation resampling with per-sample ratio. Reads interleaved channels. Returns samples written. */
int varispeed(const float *in, int nin, int ch, float *out, const float *ratio, int nout, float start) {
    double pos = start;
    for (int i = 0; i < nout; i++) {
        int j = (int)pos;
        if (j >= nin - 3) return i;
        float t = (float)(pos - j);
        int j0 = j > 0 ? j - 1 : 0;
        for (int c = 0; c < ch; c++) {
            float a = in[j0 * ch + c], b = in[j * ch + c], d = in[(j + 1) * ch + c], e = in[(j + 2) * ch + c];
            float c1 = 0.5f * (d - a), c2 = a - 2.5f * b + 2.0f * d - 0.5f * e, c3 = 0.5f * (e - a) + 1.5f * (b - d);
            out[i * ch + c] = ((c3 * t + c2) * t + c1) * t + b;
        }
        pos += ratio[i];
    }
    return nout;
}

/* Feed-forward stereo compressor gain. key is mono detector input. Returns linear gain per sample. */
void comp(const float *key, float *g, int n, float sr, float thr, float ratio, float att, float rel, float knee) {
    float ca = expf(-1.0f / (att * sr)), cr = expf(-1.0f / (rel * sr));
    float crm = expf(-1.0f / (0.005f * sr));
    float env = 0, ms = 0;
    for (int i = 0; i < n; i++) {
        float p = key[i] * key[i];
        ms = crm * ms + (1 - crm) * p;
        float lvl = 10.0f * log10f(ms + 1e-12f) + 3.0f;
        float o = lvl - thr, red;
        if (o <= -knee / 2) red = 0;
        else if (o < knee / 2) { float q = o + knee / 2; red = (1 - 1 / ratio) * q * q / (2 * knee); }
        else red = (1 - 1 / ratio) * o;
        float c = red > env ? ca : cr;
        env = c * env + (1 - c) * red;
        g[i] = powf(10.0f, -env / 20.0f);
    }
}

/* Waveguide string. excite: initial excitation. Adds output into out. */
void string(float *out, const float *exc, int ne, int n, float sr, float f, float t60, float damp, float stiff, float pick) {
    float len = sr / f;
    int N = (int)len + 8;
    float *buf = calloc(N, sizeof(float));
    int pe = (int)(len * pick);
    float *ex = calloc(ne + pe + 1, sizeof(float));
    for (int i = 0; i < ne; i++) { ex[i] += exc[i]; ex[i + pe] -= 0.8f * exc[i]; }
    float lp = 0, ax = 0, ay = 0, bx = 0, by = 0;
    /* one-pole lowpass delay and allpass delay compensation (approx, at low frequency) */
    float c = damp;
    float dlp = c / (1 - c);
    float a = stiff;
    float dap = (1 - a) / (1 + a);
    float D = len - dlp - 2 * dap;
    if (D < 2) D = 2;
    int Di = (int)D;
    float frac = D - Di;
    if (frac < 0.2f) { frac += 1; Di -= 1; }
    float ap = (1 - frac) / (1 + frac);
    float fx = 0, fy = 0;
    float gain = powf(0.001f, 1.0f / (f * t60));
    int w = 0;
    for (int i = 0; i < n; i++) {
        int r = w - Di; if (r < 0) r += N;
        float v = buf[r];
        float y = ap * v + fx - ap * fy; fx = v; fy = y;
        lp = (1 - c) * y + c * lp;
        y = a * lp + ax - a * ay; ax = lp; ay = y;
        v = a * y + bx - a * by; bx = y; by = v;
        v *= gain;
        if (i < ne + pe) v += ex[i];
        buf[w] = v;
        if (++w >= N) w = 0;
        out[i] += v;
    }
    free(buf); free(ex);
}

/* Modulated chorus into stereo. */
void chorus(const float *in, float *out, int n, float sr, float depth, float rate, float mix) {
    int N = 4096;
    float *buf = calloc(N, sizeof(float));
    int w = 0;
    for (int i = 0; i < n; i++) {
        buf[w] = in[i];
        for (int c = 0; c < 2; c++) {
            float acc = 0;
            for (int v = 0; v < 2; v++) {
                float ph = 6.2831853f * rate * (1 + 0.37f * v) * i / sr + c * 1.9f + v * 3.1f;
                float d = (0.009f + 0.005f * v + depth * sinf(ph)) * sr;
                float r = w - d; if (r < 0) r += N;
                int j = (int)r; float t = r - j;
                acc += buf[j % N] * (1 - t) + buf[(j + 1) % N] * t;
            }
            out[2 * i + c] = in[i] * (1 - 0.5f * mix) + acc * 0.6f * mix;
        }
        w = (w + 1) % N;
    }
    free(buf);
}

/* Damped resonators with slight pitch glide: modes[k] = {freq, amp, t60, detuneHz}. */
void modes(float *out, int n, float sr, const float *m, int nm, float glide, float gtime, unsigned seed) {
    for (int k = 0; k < nm; k++) {
        float f = m[4 * k], amp = m[4 * k + 1], t60 = m[4 * k + 2];
        if (f > sr * 0.45f) continue;
        float att = m[4 * k + 3];
        float dec = powf(0.001f, 1.0f / (t60 * sr));
        int lim = (int)(t60 * sr * 1.1f); if (lim > n) lim = n;
        float ph = frnd(&seed) * 6.28f;
        float env = amp;
        int gc = (int)(gtime * sr * 6);
        float gc_k = expf(-1.0f / (gtime * sr + 1));
        float g = glide;
        float w = 6.2831853f * f / sr;
        float ia = att > 0 ? 1.0f / (att * sr) : 1e9f;
        for (int i = 0; i < lim; i++) {
            float r = i * ia; if (r > 1) r = 1;
            if (att > 0) r = r * r;
            out[i] += env * r * sinf(ph);
            env *= dec;
            if (i < gc) { ph += w * (1 + g); g *= gc_k; } else ph += w;
            if (ph > 6.2831853f) ph -= 6.2831853f;
        }
    }
}
