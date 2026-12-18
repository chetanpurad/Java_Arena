"""Chapter 8: multithreading. Every program here waits for its threads (join), so the output is always the same."""
from .base import coding, debug, mcq, prog

MT = 'Multithreading'

PROBLEMS = [
    coding(MT, 'Sum in Another Thread', 'Easy',
           'Create a class `SumThread` that `extends Thread`. It is given `n`, and its `run()` method adds the numbers from 1 to `n` '
           'and stores the answer in a field.\n\nIn `main`, read `n`, create the thread, call `start()`, wait for it with `join()`, '
           'and then print `Sum: ` and the answer.\n\nWithout `join()`, `main` might print before the thread has finished.',
           'One integer `n`.', '`Sum: ` and the sum of 1 to `n`.',
           ['10', '1', '100', '0', '100000'],
           prog(r'''
        SumThread t = new SumThread(sc.nextInt());
        t.start();
        t.join();
        System.out.println("Sum: " + t.sum);''', classes=r'''
class SumThread extends Thread {
    int n;
    long sum;

    SumThread(int n) {
        this.n = n;
    }

    @Override
    public void run() {
        for (int i = 1; i <= n; i++) sum += i;
    }
}''', throws=' throws InterruptedException'),
           constraints='0 <= n <= 10^5'),
    coding(MT, 'A Thread with a Name', 'Easy',
           'Create a thread using the `Runnable` interface. Its `run()` method prints `Running in ` followed by the name of the thread '
           'that is executing it: `Thread.currentThread().getName()`.\n\nRead a name and a priority (1 to 10). Create the thread, set its '
           'name and priority, and print exactly these lines:\n\n1. `Name: ` and `getName()`\n2. `Priority: ` and `getPriority()`\n'
           '3. `Alive before start: ` and `isAlive()`\n4. (start the thread and join it; the thread prints its own line)\n'
           '5. `Alive after join: ` and `isAlive()`',
           'A name (one word) and an integer from 1 to 10.', 'Five lines.',
           ['Worker 7', 'Printer 1', 'Fast 10', 'T 5'],
           prog(r'''
        Thread t = new Thread(new Task());
        t.setName(sc.next());
        t.setPriority(sc.nextInt());
        System.out.println("Name: " + t.getName());
        System.out.println("Priority: " + t.getPriority());
        System.out.println("Alive before start: " + t.isAlive());
        t.start();
        t.join();
        System.out.println("Alive after join: " + t.isAlive());''', classes=r'''
class Task implements Runnable {
    @Override
    public void run() {
        System.out.println("Running in " + Thread.currentThread().getName());
    }
}''', throws=' throws InterruptedException'),
           ),
    coding(MT, 'Many Workers, One Array', 'Medium',
           'Read `n` numbers. Create `n` threads: thread `i` calculates the square of the `i`-th number and stores it at position `i` '
           'of a shared result array. Start **all** the threads first, then `join` all of them, and only then print the results on one line.\n\n'
           'Each thread writes to its own position, so they do not disturb each other.',
           'Line 1: `n`. Line 2: `n` integers.', 'The `n` squares separated by spaces.',
           ['4\n1 2 3 4', '1\n9', '5\n-3 0 3 10 100', '3\n7 7 7', '8\n1 2 3 4 5 6 7 8'],
           prog(r'''
        int n = sc.nextInt();
        int[] numbers = new int[n];
        long[] squares = new long[n];
        for (int i = 0; i < n; i++) numbers[i] = sc.nextInt();
        Thread[] threads = new Thread[n];
        for (int i = 0; i < n; i++) {
            final int index = i;
            threads[i] = new Thread(new Runnable() {
                @Override
                public void run() {
                    squares[index] = (long) numbers[index] * numbers[index];
                }
            });
            threads[i].start();
        }
        for (Thread t : threads) t.join();
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < n; i++) {
            if (i > 0) out.append(' ');
            out.append(squares[i]);
        }
        System.out.println(out);''', throws=' throws InterruptedException'),
           constraints='1 <= n <= 20, -10^4 <= numbers <= 10^4'),
    coding(MT, 'The Synchronized Counter', 'Medium',
           'When several threads change the same variable at the same time, updates can be lost. A `synchronized` method lets only one '
           'thread in at a time.\n\nCreate a class `Counter` with a `synchronized void increment()` method and a `get()` method. '
           'Read `t` and `k`. Start `t` threads that each call `increment()` `k` times on the **same** counter. Wait for all of them and '
           'print `Count: ` and the final value, which must be exactly `t * k`.',
           'Two integers `t` and `k`.', '`Count: ` and the final value.',
           ['4 1000', '1 1', '8 5000', '2 0', '10 10000'],
           prog(r'''
        int t = sc.nextInt(), k = sc.nextInt();
        Counter counter = new Counter();
        Thread[] threads = new Thread[t];
        for (int i = 0; i < t; i++) {
            threads[i] = new Thread(new Runnable() {
                @Override
                public void run() {
                    for (int j = 0; j < k; j++) counter.increment();
                }
            });
            threads[i].start();
        }
        for (Thread th : threads) th.join();
        System.out.println("Count: " + counter.get());''', classes=r'''
class Counter {
    private int value;

    synchronized void increment() {
        value++;
    }

    synchronized int get() {
        return value;
    }
}''', throws=' throws InterruptedException'),
           constraints='1 <= t <= 10, 0 <= k <= 10000'),

    debug(MT, 'The Assistant Who Never Came', 'Medium',
          'The lab in-charge hired an assistant (a second thread) to total the stock register, so that the main thread could get on with '
          'other work. The assistant should do the adding, and the report should say who did it.\n\nExpected for `n = 10`:\n\n'
          '```\nAdded by Assistant\nTotal: 55\n```\n\nThe report says the work was done by `main`. The assistant was created, given a name, '
          'and then never actually asked to start working; the in-charge did everything personally. And once that is fixed, the total is '
          'printed before the assistant has finished.\n\n**2 bugs.**',
          'One integer `n`.', 'Line 1: `Added by Assistant`. Line 2: `Total: ` and the sum of 1 to `n`.',
          ['10', '1', '100', '5000'],
          prog(r'''
        Adder adder = new Adder(sc.nextInt());
        Thread assistant = new Thread(adder);
        assistant.setName("Assistant");
        assistant.run();
        System.out.println("Total: " + adder.total);''', classes=r'''
class Adder implements Runnable {
    int n;
    long total;

    Adder(int n) {
        this.n = n;
    }

    @Override
    public void run() {
        for (int i = 1; i <= n; i++) {
            total += i;
        }
        System.out.println("Added by " + Thread.currentThread().getName());
    }
}''', throws=' throws InterruptedException'),
          prog(r'''
        Adder adder = new Adder(sc.nextInt());
        Thread assistant = new Thread(adder);
        assistant.setName("Assistant");
        assistant.start();
        assistant.join();
        System.out.println("Total: " + adder.total);''', classes=r'''
class Adder implements Runnable {
    int n;
    long total;

    Adder(int n) {
        this.n = n;
    }

    @Override
    public void run() {
        for (int i = 1; i <= n; i++) {
            total += i;
        }
        System.out.println("Added by " + Thread.currentThread().getName());
    }
}''', throws=' throws InterruptedException'),
          bugs=2, hints=['Calling run() is an ordinary method call: it runs in the thread that called it. Which method creates a new thread?',
                         'How does main wait for another thread to finish?'],
          constraints='1 <= n <= 10^5'),
    debug(MT, 'The Kitchen Where Nobody Cooks', 'Hard',
          'The hostel mess has `n` cooks. Cook `i` must double the quantity of recipe `i`, all of them working at the same time, and the '
          'manager prints the new quantities when everyone has finished.\n\nTonight every quantity came out as **0**. The cooks were hired '
          '(the threads were created), but nobody handed them a recipe. And the manager only ever waits for the first cook before '
          'announcing that dinner is ready.\n\n**2 bugs.**',
          'Line 1: `n`. Line 2: `n` integers.', 'The `n` doubled quantities separated by spaces.',
          ['3\n5 10 15', '1\n7', '4\n1 2 3 4', '6\n100 200 300 400 500 600'],
          prog(r'''
        int n = sc.nextInt();
        int[] quantity = new int[n];
        int[] doubled = new int[n];
        for (int i = 0; i < n; i++) {
            quantity[i] = sc.nextInt();
        }
        Thread[] cooks = new Thread[n];
        for (int i = 0; i < n; i++) {
            final int index = i;
            Runnable recipe = new Runnable() {
                @Override
                public void run() {
                    doubled[index] = quantity[index] * 2;
                }
            };
            cooks[i] = new Thread();
            cooks[i].start();
        }
        for (int i = 0; i < n; i++) {
            cooks[0].join();
        }
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < n; i++) {
            if (i > 0) {
                out.append(' ');
            }
            out.append(doubled[i]);
        }
        System.out.println(out);''', throws=' throws InterruptedException'),
          prog(r'''
        int n = sc.nextInt();
        int[] quantity = new int[n];
        int[] doubled = new int[n];
        for (int i = 0; i < n; i++) {
            quantity[i] = sc.nextInt();
        }
        Thread[] cooks = new Thread[n];
        for (int i = 0; i < n; i++) {
            final int index = i;
            Runnable recipe = new Runnable() {
                @Override
                public void run() {
                    doubled[index] = quantity[index] * 2;
                }
            };
            cooks[i] = new Thread(recipe);
            cooks[i].start();
        }
        for (int i = 0; i < n; i++) {
            cooks[i].join();
        }
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < n; i++) {
            if (i > 0) {
                out.append(' ');
            }
            out.append(doubled[i]);
        }
        System.out.println(out);''', throws=' throws InterruptedException'),
          bugs=2, hints=['A Thread does the work of the Runnable it is given. What was each thread given?',
                         'Look closely at which cook the manager waits for, each time round the loop.'],
          constraints='1 <= n <= 20'),
]

MCQS = [
    mcq(MT, 'Which method must be called to begin a new thread of execution?', ['start()', 'run()', 'begin()', 'execute()'], 0,
        'start() creates the new thread, which then calls run().'),
    mcq(MT, 'What happens if you call `run()` directly instead of `start()`?',
        ['run() executes in the current thread, like any ordinary method; no new thread is created', 'A new thread is created as usual',
         'A compilation error', 'An exception is thrown'], 0,
        'Only start() creates a new thread.', difficulty='Medium'),
    mcq(MT, 'What are the two ways of creating a thread in Java?',
        ['Extend the Thread class, or implement the Runnable interface', 'Extend Runnable, or implement Thread',
         'Use the keyword thread, or the keyword parallel', 'Call System.thread(), or Thread.create()'], 0,
        'Implementing Runnable is usually preferred because the class can still extend another class.'),
    mcq(MT, 'Which method does the `Runnable` interface declare?', ['run()', 'start()', 'execute()', 'call()'], 0,
        'Runnable has the single method `void run()`.'),
    mcq(MT, 'What does `t.join()` do?',
        ['Makes the current thread wait until thread t has finished', 'Starts thread t', 'Merges two threads into one', 'Stops thread t immediately'], 0,
        'join is how one thread waits for another to end.'),
    mcq(MT, 'What is the range of thread priorities, and what is the default?',
        ['1 to 10, default 5', '0 to 100, default 50', '1 to 5, default 3', '0 to 10, default 0'], 0,
        'Thread.MIN_PRIORITY is 1, NORM_PRIORITY is 5 and MAX_PRIORITY is 10.'),
    mcq(MT, 'What does the `synchronized` keyword on a method guarantee?',
        ['Only one thread at a time can execute it on the same object', 'The method runs faster', 'The method runs in a new thread',
         'The method cannot throw exceptions'], 0,
        'A thread must hold the object\'s lock to enter a synchronized method; others wait.'),
    mcq(MT, 'Two threads each execute `count++` 1000 times on a shared variable without synchronization. What can the final value be?',
        ['2000 or less, because some updates may be lost', 'Always exactly 2000', 'Always exactly 1000', 'More than 2000'], 0,
        'count++ is read, add, write. Two threads can read the same old value and one update is lost. This is a race condition.',
        difficulty='Medium'),
    mcq(MT, 'Which method tells whether a thread has been started and has not yet finished?', ['isAlive()', 'isRunning()', 'hasStarted()', 'getState() == 1'], 0,
        'isAlive() returns true between start() and the end of run().'),
    mcq(MT, 'What happens when `start()` is called a second time on the same Thread object?',
        ['IllegalThreadStateException is thrown', 'The thread runs again', 'Nothing happens', 'A compilation error'], 0,
        'A thread can be started only once.', difficulty='Medium'),
    mcq(MT, 'What does `Thread.sleep(1000)` do?',
        ['Pauses the current thread for about one second', 'Stops the program for good', 'Pauses all threads', 'Makes the thread run 1000 times'], 0,
        'sleep is a static method that pauses the thread calling it; the time is in milliseconds.'),
    mcq(MT, 'Which thread runs the `main` method?', ['The main thread, created automatically when the program starts', 'A thread you must create yourself',
                                                    'The garbage collector thread', 'No thread; main runs outside threads'], 0,
        'Every Java program starts with one thread, named "main".'),
]
