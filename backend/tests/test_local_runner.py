"""Built-in (no Docker) Java runner. Runs only where a JDK is installed on a POSIX host, e.g. the hosting image."""
import os
import unittest
import unittest.mock

from django.test import SimpleTestCase

from submissions import local_runner


def main_(body):
    return ('import java.util.*; import java.io.*;\npublic class Main { public static void main(String[] a) throws Exception { '
            + body + ' } }')


@unittest.skipUnless(local_runner.available(), 'needs a JDK on a POSIX host')
class LocalRunnerTests(SimpleTestCase):
    def run_java(self, source, stdins=('',), time_limit=3, memory=128):
        return local_runner.execute(source, list(stdins), time_limit, memory)

    def test_compiles_and_runs_with_stdin(self):
        r = self.run_java(main_('Scanner s = new Scanner(System.in); System.out.println(s.nextInt() + s.nextInt());'), ['3 4', '10 -2'])
        self.assertTrue(r['compile']['ok'], r)
        self.assertEqual([x['stdout'].strip() for x in r['runs']], ['7', '8'])
        self.assertGreater(r['runs'][0]['memory_kb'], 1000)

    def test_compile_error(self):
        r = self.run_java('public class Main { void x() { int a = ; } }')
        self.assertFalse(r['compile']['ok'])
        self.assertIn('error', r['compile']['output'])

    def test_runtime_error_and_time_limit(self):
        r = self.run_java(main_('int[] x = new int[1]; System.out.println(x[5]);'))
        self.assertNotEqual(r['runs'][0]['exit_code'], 0)
        self.assertIn('ArrayIndexOutOfBounds', r['runs'][0]['stderr'])
        r = self.run_java(main_('while (true) {}'), time_limit=2)
        self.assertTrue(r['runs'][0]['timed_out'], r['runs'][0])

    def test_memory_limit(self):
        r = self.run_java(main_('List<long[]> l = new ArrayList<>(); while (true) l.add(new long[1 << 20]);'), memory=64)
        self.assertTrue(r['runs'][0]['oom'], r['runs'][0])

    @unittest.skipUnless(hasattr(os, 'geteuid') and os.geteuid() == 0, 'needs the app to run as root so it can drop privileges')
    def test_student_code_cannot_read_the_application_or_its_secrets(self):
        os.environ['JAVAARENA_TEST_SECRET'] = 'TOP-SECRET'
        r = self.run_java(main_(
            'System.out.println("user=" + System.getProperty("user.name") + " app=" + new File("/app/backend/manage.py").canRead()'
            ' + " settings=" + new File("/app/backend/codeplatform/settings.py").canRead()'
            ' + " procenv=" + new File("/proc/1/environ").canRead() + " env=" + System.getenv("JAVAARENA_TEST_SECRET")'
            ' + " dburl=" + System.getenv("DATABASE_URL") + " key=" + System.getenv("SECRET_KEY"));'))
        out = r['runs'][0]['stdout']
        for expected in ('app=false', 'settings=false', 'procenv=false', 'env=null', 'dburl=null', 'key=null'):
            self.assertIn(expected, out)
        self.assertNotIn('user=root', out)

    def shared(self):
        if not os.path.isfile(os.path.join(local_runner.HARNESS_DIR, 'Harness.class')):
            self.skipTest('the shared Java start is not installed here')
        starts = []
        real = local_runner._harness_session

        def counting(*args, **kwargs):
            starts.append(1)
            return real(*args, **kwargs)

        patcher = unittest.mock.patch.object(local_runner, '_harness_session', counting)
        patcher.start()
        self.addCleanup(patcher.stop)
        return starts

    def test_all_test_cases_share_one_start_of_java_and_each_starts_fresh(self):
        starts = self.shared()
        # A static counter would carry over between test cases if the program were not reloaded each time.
        r = self.run_java('import java.util.*;\npublic class Main { static int calls = 0; static List<Integer> seen = new ArrayList<>();\n'
                          'public static void main(String[] a) { Scanner s = new Scanner(System.in); calls++; seen.add(s.nextInt()); '
                          'System.out.print("calls=" + calls + " seen=" + seen); System.err.print("note " + calls); } }',
                          ['1', '2', '3', '4'])
        self.assertEqual([x['stdout'] for x in r['runs']], ['calls=1 seen=[1]', 'calls=1 seen=[2]', 'calls=1 seen=[3]', 'calls=1 seen=[4]'])
        self.assertEqual([x['stderr'] for x in r['runs']], ['note 1'] * 4)
        self.assertEqual([x['exit_code'] for x in r['runs']], [0] * 4)
        self.assertEqual(len(starts), 1)
        self.assertGreater(r['runs'][3]['memory_kb'], 1000)

    def test_shared_start_gives_the_same_results_as_separate_starts(self):
        self.shared()
        source = main_(
            'Scanner s = new Scanner(System.in); int n = s.nextInt(); System.out.println("n=" + n); '
            'if (n == 1) { int[] x = new int[1]; x[n + 4] = 1; } '
            'if (n == 2) { System.out.print("bye"); System.exit(3); } '
            'if (n == 3) { while (true) { n++; } } '
            'if (n == 4) { throw new IllegalStateException("bad", new RuntimeException("inner")); } '
            'if (n == 5) { new Thread(() -> { try { Thread.sleep(400); } catch (Exception e) { } System.out.println("from thread"); }).start(); } '
            'if (n == 6) { Thread t = new Thread(() -> { while (true) { } }); t.setDaemon(true); t.start(); } '
            'System.out.println("end " + n);')
        inputs = ['0', '1', '2', '3', '4', '5', '6', '7']
        together = self.run_java(source, inputs, time_limit=2)
        with unittest.mock.patch.object(local_runner, 'SHARED_ON', False):
            apart = self.run_java(source, inputs, time_limit=2)
        for i, (a, b) in enumerate(zip(together['runs'], apart['runs'], strict=True)):
            for key in ('stdout', 'stderr', 'exit_code', 'timed_out', 'oom', 'output_truncated'):
                if key == 'exit_code' and a['timed_out']:
                    continue
                self.assertEqual(a[key], b[key], f'test case {i}: {key}')
        self.assertEqual(together['runs'][2]['exit_code'], 3)
        self.assertTrue(together['runs'][3]['timed_out'])
        self.assertIn('Exception in thread "main" java.lang.IllegalStateException: bad', together['runs'][4]['stderr'])
        self.assertNotIn('Harness', ''.join(x['stderr'] for x in together['runs']))
        self.assertEqual(together['runs'][7]['stdout'].split(), ['n=7', 'end', '7'])

    def test_a_program_cannot_look_ahead_at_later_test_cases(self):
        self.shared()
        r = self.run_java(main_(
            'Scanner s = new Scanner(System.in); System.out.println("mine=" + s.next()); '
            'InputStream raw = new FileInputStream(FileDescriptor.in); Thread.sleep(300); System.out.println("ahead=" + raw.available()); '
            'for (File f : new File(".").listFiles()) System.out.println("file=" + f.getName());'), ['first', 'SECRET-HIDDEN-INPUT'])
        self.assertIn('mine=first', r['runs'][0]['stdout'])
        self.assertIn('ahead=0', r['runs'][0]['stdout'])
        self.assertNotIn('SECRET', r['runs'][0]['stdout'])
        self.assertIn('mine=SECRET-HIDDEN-INPUT', r['runs'][1]['stdout'])

    def test_finds_the_class_that_holds_main(self):
        cases = {
            'public class Main { static class Node { int v; } public static void main(String[] a) {} }': ('Main.java', 'Main'),
            'class Helper { void x() {} }\nclass Program { public static void main(String[] a) {} }': ('Program.java', 'Program'),
            'class A { char c = \'{\'; String s = "class B {"; public static void main(String[] a) {} }': ('A.java', 'A'),
            'package p.q; public class Shop { enum Kind { A } public static void main(String[] a) {} }': ('Shop.java', 'p.q.Shop'),
            'public class Outer { static class Inner { public static void main(String[] a) {} } }': ('Outer.java', 'Outer$Inner'),
        }
        for source, expected in cases.items():
            self.assertEqual(local_runner.layout(source), expected, source)
        r = self.run_java('public class Outer { static class Inner { public static void main(String[] a) { System.out.println(5); } } }')
        self.assertEqual(r['runs'][0]['stdout'].strip(), '5')

    @unittest.skipUnless(local_runner._compiler.enabled(), 'the always-running compiler is not installed here')
    def test_always_running_compiler_matches_the_ordinary_one(self):
        nested = ('package demo.app; import java.util.*;\npublic class Shop { interface Price { int of(int n); } '
                  'static class Item { int n = 4; } enum Kind { A, B }\n'
                  'public static void main(String[] a) { Price p = n -> n * 3; String s = "v=" + p.of(new Item().n) + Kind.B; '
                  'System.out.println(s); } }')
        broken = 'public class Main { public static void main(String[] a) { int x = "text"; } }'
        seen = {}
        for mode in ('warm', 'cold'):
            with unittest.mock.patch.object(local_runner, 'COMPILER_ON', mode == 'warm'):
                good, bad = self.run_java(nested), self.run_java(broken)
            self.assertTrue(good['compile']['ok'], good)
            self.assertEqual(good['runs'][0]['stdout'].strip(), 'v=12B')
            self.assertFalse(bad['compile']['ok'])
            seen[mode] = bad['compile']['output'].strip()
        self.assertIn('Main.java:1: error: incompatible types', seen['warm'])
        self.assertEqual(seen['warm'], seen['cold'])
        # The compiler really did stay running, as its own user, and survives a program it cannot compile.
        self.assertIsNone(local_runner._compiler._proc.poll())
        first = local_runner._compiler._proc.pid
        self.run_java(main_('System.out.println(1);'))
        self.assertEqual(local_runner._compiler._proc.pid, first)

    def test_falls_back_when_the_always_running_compiler_dies(self):
        if not local_runner._compiler.enabled():
            self.skipTest('the always-running compiler is not installed here')
        self.run_java(main_('System.out.println(1);'))
        local_runner._compiler._proc.kill()
        r = self.run_java(main_('System.out.println(2);'))
        self.assertEqual(r['runs'][0]['stdout'].strip(), '2')

    def test_programs_running_side_by_side_do_not_disturb_each_other(self):
        """With several programs at once, finishing (and cleaning up) one must not kill another."""
        import threading
        slots = threading.BoundedSemaphore(3)
        source = main_('Scanner s = new Scanner(System.in); int n = s.nextInt(); long t = 0; '
                       'for (int i = 0; i < 3000000; i++) t += i % 7; System.out.println(n * 2);')
        results = {}

        def one(i):
            results[i] = self.run_java(source, [str(i), str(i + 100)])

        with unittest.mock.patch.object(local_runner, '_slots', slots), unittest.mock.patch.object(local_runner, 'CONCURRENCY', 3):
            threads = [threading.Thread(target=one, args=(i,)) for i in range(6)]
            for t in threads:
                t.start()
            for t in threads:
                t.join(240)
        for i in range(6):
            self.assertTrue(results[i]['compile']['ok'], results[i])
            self.assertEqual([x['stdout'].strip() for x in results[i]['runs']], [str(i * 2), str((i + 100) * 2)])
