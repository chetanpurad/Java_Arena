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
