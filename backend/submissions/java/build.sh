#!/bin/sh
# Run once while the site image is built. Produces, under $1 (default /opt/javaarena):
#   compiler/     the always-running Java compiler (CompileServer)
#   harness/      runs all test cases of a program in one start of Java (Harness)
#   startup.jsa   Java's startup data, prepared in advance, so each start of Java is faster
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
OUT=${1:-/opt/javaarena}
mkdir -p "$OUT/compiler" "$OUT/harness"
javac -d "$OUT/compiler" "$HERE/CompileServer.java"
javac -d "$OUT/harness" "$HERE/Harness.java"

# The startup file is an optimisation only: if anything here fails, the site still works without it.
(
    set -e
    WORK=$(mktemp -d)
    mkdir "$WORK/out"
    javac -XDstringConcat=inline -d "$WORK/out" "$HERE/Typical.java"
    cd "$WORK"
    # Two test cases for the harness, in its own format: length + input, twice, then "stop".
    python3 -c "
import struct, sys
data = b'12 7 3.5 hello\nhello world\ntrue\n'
sys.stdout.buffer.write((struct.pack('>i', len(data)) + data) * 2 + struct.pack('>i', -1))" > cases.bin
    # 1. Record every part of Java a typical student program loads.
    java -XX:DumpLoadedClassList=classes.lst -cp "$OUT/harness" Harness Typical < cases.bin > /dev/null 2>&1
    grep -q 'Sum = 19' stdout
    grep -v -e Typical -e Harness classes.lst > jdk.lst
    # 2. Prepare those parts once and save them.
    java -Xshare:dump -XX:SharedClassListFile=jdk.lst -XX:SharedArchiveFile="$OUT/startup.jsa" > dump.log 2>&1 || { tail -5 dump.log; exit 1; }
    # 3. Prove that a run with the same options the site uses can really use the file.
    rm -f stdout
    java -Xshare:on -XX:SharedArchiveFile="$OUT/startup.jsa" -Xmx128m -Xss8m -XX:+UseSerialGC -XX:TieredStopAtLevel=1 \
        -XX:MaxMetaspaceSize=64m -cp "$OUT/harness" Harness Typical < cases.bin > /dev/null 2>&1
    grep -q 'Sum = 19' stdout
    cd /
    rm -rf "$WORK"
) || { echo "WARNING: startup file not built; student runs will use Java's default startup."; rm -f "$OUT/startup.jsa"; }

chmod -R a+rX "$OUT"
ls -l "$OUT"
