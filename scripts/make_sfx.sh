#!/bin/sh
# Make the app's sound effects (assets/sfx) from scratch with ffmpeg, so
# they're ours to use: no samples from anywhere. Run again to remake them.
set -e
cd "$(dirname "$0")/../assets/sfx"
A="-ar 48000 -ac 1 -c:a pcm_s16le"
# Whoosh: noise swept through a band filter, swelling in and fading out.
ffmpeg -v error -y -f lavfi -i "anoisesrc=d=0.45:c=pink:a=0.9:r=48000" \
  -af "bandpass=f=1400:width_type=h:w=1800,highpass=f=250,afade=t=in:d=0.18:curve=exp,afade=t=out:st=0.18:d=0.27:curve=qsin,volume=2.2,alimiter=limit=0.9" $A whoosh.wav
# Pop: a short tone that drops in pitch.
ffmpeg -v error -y -f lavfi -i "aevalsrc='0.9*sin(2*PI*(720*t-1500*t*t))*exp(-t*28)':s=48000:d=0.14" \
  -af "afade=t=in:d=0.004,alimiter=limit=0.9" $A pop.wav
# Click: a very short, bright tick.
ffmpeg -v error -y -f lavfi -i "aevalsrc='0.55*sin(2*PI*2600*t)*exp(-t*220)+0.2*sin(2*PI*5200*t)*exp(-t*400)':s=48000:d=0.05" \
  -af "alimiter=limit=0.9" $A click.wav
# Ding: a bell with two overtones, ringing out.
ffmpeg -v error -y -f lavfi -i "aevalsrc='0.55*sin(2*PI*1318.5*t)*exp(-3.2*t)+0.25*sin(2*PI*2637*t)*exp(-5*t)+0.12*sin(2*PI*3951*t)*exp(-8*t)':s=48000:d=1.3" \
  -af "afade=t=in:d=0.003,alimiter=limit=0.9" $A ding.wav
