import java.io.BufferedOutputStream;
import java.io.ByteArrayInputStream;
import java.io.DataInputStream;
import java.io.EOFException;
import java.io.File;
import java.io.FileDescriptor;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.PrintStream;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.net.URL;
import java.net.URLClassLoader;
import java.nio.charset.Charset;
import java.util.Arrays;

/**
 * Runs one student program against several test cases inside a single start of Java, because
 * starting Java costs far more than running a small program. See local_runner.py for the other end.
 *
 * For every test case the program gets a brand-new copy of its classes (so static variables start
 * fresh), its own standard input, and its output goes to the files "stdout" and "stderr" in the
 * working directory - exactly as if it had been started on its own.
 *
 * Conversation with the application over this process's real standard input / output:
 *   harness: "R"                      ready for a test case
 *   app    : 4-byte length + input    (the input of one test case; a negative length means stop)
 *   harness: "D <exit code>"          the program finished that test case
 * The input of a test case is only sent when its turn comes, so a program cannot look ahead at
 * later (hidden) test cases. Time and memory limits are enforced from outside, by the application.
 * If a program leaves this Java process in a doubtful state (threads still running, out of memory),
 * the harness stops after reporting, and the application starts a fresh one for the next test case.
 */
public class Harness {
    private static volatile boolean reusable = true;

    public static void main(String[] args) throws Exception {
        String mainClass = args[0];
        DataInputStream control = new DataInputStream(new FileInputStream(FileDescriptor.in));
        PrintStream report = new PrintStream(new FileOutputStream(FileDescriptor.out), true);
        Charset charset = System.out.charset();
        PrintStream nowhere = new PrintStream(OutputStream.nullOutputStream());
        InputStream empty = InputStream.nullInputStream();
        System.setIn(empty);
        System.setOut(nowhere);
        System.setErr(nowhere);
        URL[] classes = {new File("out").toURI().toURL()};

        while (true) {
            report.print("R\n");
            int length;
            try {
                length = control.readInt();
            } catch (EOFException closed) {
                break;
            }
            if (length < 0) {
                break;
            }
            byte[] input = new byte[length];
            control.readFully(input);

            int[] exitCode = {0};
            try (PrintStream out = new PrintStream(new BufferedOutputStream(new FileOutputStream("stdout"), 128), true, charset);
                 PrintStream err = new PrintStream(new BufferedOutputStream(new FileOutputStream("stderr"), 128), true, charset)) {
                System.setIn(new ByteArrayInputStream(input));
                System.setOut(out);
                System.setErr(err);
                ThreadGroup group = new ThreadGroup("main");
                URLClassLoader loader = new URLClassLoader(classes, ClassLoader.getPlatformClassLoader());
                Thread program = new Thread(group, new Runnable() {
                    @Override
                    public void run() {
                        exitCode[0] = runMain(loader, mainClass);
                    }
                }, "main");
                program.setContextClassLoader(loader);
                program.start();
                program.join();
                waitForOtherThreads(group);            // like Java itself: wait for the program's own threads
                out.flush();
                err.flush();
            } finally {
                System.setIn(empty);
                System.setOut(nowhere);
                System.setErr(nowhere);
            }
            report.print("D " + exitCode[0] + "\n");
            if (!reusable) {
                break;
            }
        }
        Runtime.getRuntime().halt(0);
    }

    private static int runMain(ClassLoader loader, String mainClass) {
        Method main;
        try {
            main = Class.forName(mainClass, false, loader).getMethod("main", String[].class);
            if (!Modifier.isStatic(main.getModifiers())) {
                throw new NoSuchMethodException();
            }
            main.setAccessible(true);
        } catch (ClassNotFoundException | LinkageError missing) {
            System.err.println("Error: Could not find or load main class " + mainClass);
            return 1;
        } catch (NoSuchMethodException | RuntimeException missing) {
            System.err.println("Error: Main method not found in class " + mainClass + ", please define the main method as:\n"
                    + "   public static void main(String[] args)");
            return 1;
        }
        try {
            main.invoke(null, (Object) new String[0]);
            return 0;
        } catch (Throwable thrown) {
            Throwable problem = thrown instanceof InvocationTargetException && thrown.getCause() != null ? thrown.getCause() : thrown;
            if (problem instanceof VirtualMachineError) {
                reusable = false;                      // out of memory / stack overflow: do not trust this process again
            }
            try {
                Throwable t = problem;
                for (int depth = 0; t != null && depth < 20; depth++, t = t.getCause()) {
                    hideHarnessFrames(t, mainClass);
                }
                System.err.print("Exception in thread \"main\" ");
                problem.printStackTrace();
            } catch (Throwable ignored) {
                reusable = false;
            }
            return 1;
        }
    }

    /** Cut the stack trace after the program's own main(), so it reads exactly as when Java runs the program directly. */
    private static void hideHarnessFrames(Throwable t, String mainClass) {
        StackTraceElement[] frames = t.getStackTrace();
        for (int i = frames.length - 1; i >= 0; i--) {
            if (frames[i].getClassName().equals(mainClass) && frames[i].getMethodName().equals("main")) {
                t.setStackTrace(Arrays.copyOf(frames, i + 1));
                return;
            }
        }
    }

    private static void waitForOtherThreads(ThreadGroup group) throws InterruptedException {
        while (true) {
            Thread[] threads = new Thread[group.activeCount() + 8];
            int count = group.enumerate(threads, true);
            Thread waitFor = null;
            boolean left = false;
            for (int i = 0; i < count; i++) {
                if (threads[i].isAlive()) {
                    left = true;
                    if (!threads[i].isDaemon()) {
                        waitFor = threads[i];
                    }
                }
            }
            if (waitFor == null) {
                if (left) {
                    reusable = false;                  // background threads still running: start afresh next time
                }
                return;
            }
            waitFor.join();
        }
    }
}
