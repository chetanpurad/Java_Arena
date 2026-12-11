import javax.tools.FileObject;
import javax.tools.ForwardingJavaFileManager;
import javax.tools.JavaCompiler;
import javax.tools.JavaFileManager;
import javax.tools.JavaFileObject;
import javax.tools.SimpleJavaFileObject;
import javax.tools.StandardJavaFileManager;
import javax.tools.ToolProvider;
import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.EOFException;
import java.io.FileDescriptor;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.io.PrintStream;
import java.io.StringWriter;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * A Java compiler that stays running, so each student's program does not pay for starting the
 * compiler from nothing. It never touches the disk and never runs student code: a source file
 * comes in on standard input, the compiled classes and the compiler's messages go back on
 * standard output. See local_runner.py for the other end.
 *
 * Request : file name, source                       (each: 4-byte length + UTF-8 bytes)
 * Response: 1 byte ok, messages, 4-byte class count, then for each class: name, bytes
 */
public class CompileServer {

    static final class Source extends SimpleJavaFileObject {
        private final String fileName;
        private final String code;

        Source(String fileName, String code) {
            super(URI.create("string:///" + fileName), Kind.SOURCE);
            this.fileName = fileName;
            this.code = code;
        }

        @Override
        public String getName() {
            return fileName;                              // shown in error messages: "Main.java:3: error: ..."
        }

        @Override
        public CharSequence getCharContent(boolean ignoreEncodingErrors) {
            return code;
        }
    }

    static final class Compiled extends SimpleJavaFileObject {
        final ByteArrayOutputStream bytes = new ByteArrayOutputStream();

        Compiled(String className) {
            super(URI.create("mem:///" + className.replace('.', '/') + ".class"), Kind.CLASS);
        }

        @Override
        public OutputStream openOutputStream() {
            return bytes;
        }
    }

    static final class InMemory extends ForwardingJavaFileManager<StandardJavaFileManager> {
        final Map<String, Compiled> classes = new LinkedHashMap<>();

        InMemory(StandardJavaFileManager delegate) {
            super(delegate);
        }

        @Override
        public JavaFileObject getJavaFileForOutput(JavaFileManager.Location location, String className,
                                                   JavaFileObject.Kind kind, FileObject sibling) {
            Compiled c = new Compiled(className);
            classes.put(className, c);
            return c;
        }
    }

    public static void main(String[] args) throws Exception {
        DataInputStream in = new DataInputStream(new BufferedInputStream(System.in, 1 << 16));
        DataOutputStream out = new DataOutputStream(new BufferedOutputStream(new FileOutputStream(FileDescriptor.out), 1 << 16));
        // Nothing but the protocol may be written to standard output.
        System.setOut(new PrintStream(OutputStream.nullOutputStream()));
        JavaCompiler compiler = ToolProvider.getSystemJavaCompiler();
        // -proc:none: never load or run annotation processors. The class path points nowhere, so
        // student code can only use the JDK. Inline string concatenation starts faster at run time.
        List<String> options = List.of("-proc:none", "-nowarn", "-implicit:none", "-XDstringConcat=inline",
                "-classpath", "/nonexistent");
        while (true) {
            String fileName;
            try {
                fileName = readString(in);
            } catch (EOFException closed) {
                return;                                   // the application has gone away
            }
            String code = readString(in);
            StringWriter messages = new StringWriter();
            boolean ok = false;
            Map<String, Compiled> classes = Map.of();
            try (InMemory files = new InMemory(compiler.getStandardFileManager(null, null, StandardCharsets.UTF_8))) {
                ok = compiler.getTask(messages, files, null, options, null, List.of(new Source(fileName, code))).call();
                classes = files.classes;
            } catch (Exception | StackOverflowError failure) {
                ok = false;
                messages.write("\nThe compiler could not process this program (" + failure.getClass().getSimpleName() + ").");
            }
            out.writeByte(ok ? 1 : 0);
            writeBytes(out, messages.toString().getBytes(StandardCharsets.UTF_8));
            if (!ok) {
                classes = Map.of();
            }
            out.writeInt(classes.size());
            for (Map.Entry<String, Compiled> e : classes.entrySet()) {
                writeBytes(out, e.getKey().getBytes(StandardCharsets.UTF_8));
                writeBytes(out, e.getValue().bytes.toByteArray());
            }
            out.flush();
        }
    }

    private static String readString(DataInputStream in) throws Exception {
        int length = in.readInt();
        if (length < 0 || length > (4 << 20)) {
            throw new IllegalStateException("bad length");
        }
        byte[] data = new byte[length];
        in.readFully(data);
        return new String(data, StandardCharsets.UTF_8);
    }

    private static void writeBytes(DataOutputStream out, byte[] data) throws Exception {
        out.writeInt(data.length);
        out.write(data);
    }
}
