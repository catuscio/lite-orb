export const fragment = `#version 300 es
precision highp float;

in vec2 vPosition;
uniform float uTime;
uniform float uEnergy;
uniform float uStopped;
uniform float uScale; // uniform size of the circle
uniform float uPress; // spring-driven swell of the pigment
uniform vec4 uBody;  // speech wave, spin, twist, inward wave
uniform vec4 uLight; // core glow, rim glow, ring radius, ring strength
uniform vec3 uPalette[4];
out vec4 fragColor;

// A fixed grain layer keeps fine detail still while the colour moves underneath.
float grain(vec2 pixel) {
    vec3 p = fract(pixel.xyx * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z) - 0.5;
}

vec3 turn(vec3 v, vec3 axis, float angle) {
    float c = cos(angle);
    return v * c + cross(axis, v) * sin(angle) + axis * dot(axis, v) * (1.0 - c);
}

void main() {
    // The projection stays a perfect circle. Only its size may breathe.
    const float depth = 4.0;
    float t = uTime;
    vec3 ray = normalize(vec3(vPosition / uScale * 0.275, -1.0));
    float r = length(ray.xy) * depth;
    float edge = fwidth(r) * 0.5;
    float alpha = 1.0 - smoothstep(1.0 - edge, 1.0 + edge, r);
    if (alpha == 0.0) {
        fragColor = vec4(0.0);
        return;
    }

    // Ray/sphere intersection. A soft pressure wave travels from the nearest
    // point towards the rim, slightly bending the pigment and its lighting.
    float z = sqrt(max(0.0, 1.0 - r * r));
    vec3 p = vec3(0.0, 0.0, depth) + ray * (-depth * ray.z - z);
    float lift = 0.0;
    float slope = 0.0;
    if (uEnergy > 0.0) {
        float beat = 12.5 * t + 0.45 * sin(2.1 * t);
        float strength = uEnergy * (0.64 + 0.36 * sin(2.24 * t + sin(t)));
        float wave = beat - 5.6 * (1.0 - z);
        lift = 0.006 * strength * z * z * sin(wave);
        slope = 0.025 * strength * z * cos(wave) + 2.0 * lift;
    }
    // Waves below displace the pigment, fading to nothing at the rim.
    vec3 inside = p;
    inside.xy *= 1.0 - 3.2 * uPress * z;
    float tilt = 0.0;
    if (uBody.x > 0.0) {
        // Speech runs across the sphere as two crossing waves.
        float a = 5.6 * p.x - 6.5 * t;
        float b = 9.2 * p.x + 1.8 * p.y + 4.6 * t;
        inside.y += uBody.x * z * (0.30 * sin(a) + 0.14 * sin(b));
        tilt = uBody.x * z * (0.34 * cos(a) + 0.20 * cos(b));
    }
    if (uBody.w > 0.0) {
        // Listening draws rings from the rim to the centre.
        float wave = 10.5 * r + 5.5 * t;
        inside.xy *= 1.0 + 0.26 * uBody.w * z * sin(wave);
        slope += 0.62 * uBody.w * z * cos(wave);
    }
    float ring = 0.0;
    if (uLight.w > 0.0) {
        float g = (r - uLight.z) / 0.17;
        ring = uLight.w * exp(-g * g);
        inside.xy *= 1.0 - 0.28 * g * ring * z;
        slope -= 0.6 * g * ring;
    }
    vec3 surface = normalize(p + vec3(p.xy * slope + vec2(0.0, tilt), 0.0));
    // Thinking turns the pigment about a tilted axis, wound tighter at the poles.
    const vec3 axis = vec3(0.351, 0.903, 0.248);
    float angle = uBody.y + 1.1 * uBody.z * p.y;
    vec3 turned = turn(inside, axis, angle);

    // Convection in depth. Fluid wells up towards the viewer in the middle of a
    // cell, spreads over the front and sinks away between cells and at the rim.
    float heat = 0.65 + 0.35 * min(1.0, uEnergy + uBody.x + uBody.z + uBody.w);
    vec2 cell = 2.5 * p.xy + vec2(0.55 * sin(0.23 * t), 0.45 * cos(0.19 * t));
    vec2 cs = cos(cell);
    vec2 sn = sin(cell);
    float well = cs.x * cs.y;
    vec3 drift = heat * vec3(z * sn.x * cs.y, z * sn.y * cs.x, 1.5 * well);
    // Keep rising towards the viewer while thinking turns the pigment.
    drift = turn(drift, axis, angle);
    // Trace two overlapping generations back to their source. Each is replaced
    // while invisible, so the fluid keeps arriving without stretching forever.
    vec3 flow = vec3(0.0);
    vec3 eddy = vec3(0.0);
    float band = 0.0;
    float stain = 0.0;
    float total = 0.0;
    for (int i = 0; i < 2; i++) {
        float age = 0.2 * t + 0.5 * float(i) + 0.12 * sin(1.7 * p.x - 1.3 * p.y);
        float born = floor(age);
        age -= born;
        float weight = 1.0 - abs(2.0 * age - 1.0);
        vec3 q = (turned - drift * (age - 0.5) * 0.95) * vec3(2.8, 2.4, 2.7);
        q += vec3(0.0, 0.0, 3.0 * lift) + 0.9 * sin(born * vec3(1.9, 2.7, 3.6) + float(i) * 2.1);
        q += 0.68 * sin(q.yzx * 1.15 + vec3(t * 0.68, t * 0.48, -t * 0.55));
        q += 0.31 * sin(q.zxy * 1.68 + vec3(-t * 0.78, t * 0.54, t * 0.89));
        vec3 f = sin(q.zxy * 1.32 + vec3(t * 0.48, -t * 0.51, t * 0.36));
        flow += weight * f;
        eddy += weight * sin(q.yzx * 1.46 - 0.90 * t);
        band += weight * (0.41 * sin(q.y - q.x * 0.9 - t * 0.62) + 0.31 * f.y);
        stain += weight * sin(q.x + q.y * 0.68 - 0.55 * t);
        total += weight * weight;
    }
    // Keep contrast constant through the crossfade.
    float gain = inversesqrt(total);
    flow *= gain;
    eddy *= gain;
    // Rising fluid domes towards the light. Sinking fluid folds into shadow.
    surface = normalize(surface + vec3(0.34 * heat * z * sn * cs.yx, 0.0));
    vec3 n = normalize(surface + flow * (0.14 + 0.12 * uEnergy));
    vec3 inner = normalize(surface + 0.27 * eddy);

    float body = smoothstep(-0.63, 0.64, 0.49 * n.y + band * gain);
    float tint = smoothstep(-0.31, 0.99, stain * gain);
    vec3 colour = mix(uPalette[0], uPalette[1], body);
    colour = mix(colour, uPalette[3], tint * (0.46 + body * 0.54));

    // A broad area light falls across the front. The opposite side catches
    // reflected light around a deeper, independently moving pool of shadow.
    float key = pow(max(0.0, dot(n, normalize(vec3(0.44, 0.11, 0.89)))), 6.0);
    float bounce = pow(max(0.0, dot(inner, normalize(vec3(-0.91, 0.44, 0.28)))), 8.0);
    float shade = pow(max(0.0, dot(inner, normalize(vec3(-0.34, -0.32, 0.89)))), 7.0);
    float light = 0.93 * key + 0.88 * bounce + 0.12 * body;
    colour = mix(colour, uPalette[2], smoothstep(0.02, 1.08, light));
    colour = pow(colour, vec3(1.20 + 0.22 * shade));
    colour *= 1.12 + 0.06 * n.y - 0.46 * shade;
    colour *= 1.0 + 0.20 * heat * z * (well - 0.35);
    colour *= 0.76 + 0.24 * smoothstep(0.04, 0.51, z);
    colour = mix(colour, vec3(1.0, 0.97, 0.92), 0.51 * light * light);
    float rim = smoothstep(0.62, 1.0, -0.55 * p.x - 0.84 * p.y + 0.15 * flow.z);
    colour += uPalette[2] * rim * 0.66 * (1.0 - smoothstep(0.0, 0.52, z));
    // Speech lights the core. Listening gathers light at the rim.
    float glow = 0.16 * uLight.x * z * z * z + 0.35 * uLight.y * (1.0 - z) * (1.0 - z) + 0.34 * ring;
    colour = mix(colour, uPalette[2], min(glow, 0.7));
    colour = mix(colour, vec3(dot(colour, vec3(0.22, 0.7, 0.08))), 0.72 * uStopped);
    colour += grain(gl_FragCoord.xy) * 0.102;
    fragColor = vec4(clamp(colour, 0.0, 1.0) * alpha, alpha);
}
`;
