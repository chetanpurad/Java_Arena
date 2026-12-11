#!/bin/sh
# Run once while the site image is built. Produces, under $1 (default /opt/javaarena):
#   compiler/     the always-running Java compiler (CompileServer)
#   startup.jsa   Java's startup data, prepared in advance, so each student run starts faster
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
OUT=${1:-/opt/javaarena}
mkdir -p "$OUT/compiler"
javac -d "$OUT/compiler" "$HERE/CompileServer.java"

# The startup file is an optimisation only: if anything here fails, the site still works without it.
(
    set -e
    WORK=$(mktemp -d)
    mkdir "$WORK/out"
    javac -XDstringConcat=inline -d "$WORK/out" "$HERE/Typical.java"
    cd "$WORK"
    INPUT='12 7 3.5 hello
hello world
true'
    # 1. Record every part of Java a typical student program loads.
    echo "$INPUT" | java -XX:DumpLoadedClassList=classes.lst -cp out Typical > /dev/null 2>&1
    grep -v Typical classes.lst > jdk.lst
    # 2. Prepare those parts once and save them.
    java -Xshare:dump -XX:SharedClassListFile=jdk.lst -XX:SharedArchiveFile="$OUT/startup.jsa" > dump.log 2>&1 || { tail -5 dump.log; exit 1; }
    # 3. Prove that a run with the same options the site uses can really use the file.
    echo "$INPUT" | java -Xshare:on -XX:SharedArchiveFile="$OUT/startup.jsa" -Xmx128m -Xss8m -XX:+UseSerialGC \
        -XX:TieredStopAtLevel=1 -XX:MaxMetaspaceSize=64m -cp out Typical > /dev/null 2>&1
    rm -rf "$WORK"
) || { echo "WARNING: startup file not built; student runs will use Java's default startup."; rm -f "$OUT/startup.jsa"; }

chmod -R a+rX "$OUT"
ls -l "$OUT"
