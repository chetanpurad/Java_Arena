"""Chapter 7: collections."""
from .base import coding, debug, mcq, prog

COL = 'Collections'

PROBLEMS = [
    coding(COL, 'ArrayList Commands', 'Medium',
           'Start with an empty `ArrayList<Integer>` and carry out `q` commands:\n\n- `ADD x`: add `x` at the end\n'
           '- `REMOVE x`: remove the first `x` in the list, if there is one\n- `GET i`: print the element at index `i`, or `Invalid index`\n'
           '- `SIZE`: print the number of elements\n\nAfter all the commands print the list with `System.out.println(list)`.',
           'Line 1: `q`. Next `q` lines: a command.', 'The output of every `GET` and `SIZE`, then the list.',
           ['6\nADD 5\nADD 8\nADD 5\nREMOVE 5\nGET 0\nSIZE', '1\nSIZE', '3\nGET 0\nADD 1\nGET 1', '5\nADD 3\nADD 3\nREMOVE 4\nREMOVE 3\nGET -1',
            '4\nADD 10\nADD 20\nADD 30\nGET 2', '2\nREMOVE 1\nSIZE'],
           prog(r'''
        ArrayList<Integer> list = new ArrayList<>();
        int q = sc.nextInt();
        for (int k = 0; k < q; k++) {
            String cmd = sc.next();
            if (cmd.equals("ADD")) {
                list.add(sc.nextInt());
            } else if (cmd.equals("REMOVE")) {
                list.remove(Integer.valueOf(sc.nextInt()));
            } else if (cmd.equals("GET")) {
                int i = sc.nextInt();
                if (i < 0 || i >= list.size()) System.out.println("Invalid index");
                else System.out.println(list.get(i));
            } else {
                System.out.println(list.size());
            }
        }
        System.out.println(list);'''),
           constraints='1 <= q <= 100',
           explanation='Be careful: list.remove(5) removes the element at index 5. To remove the value 5 use list.remove(Integer.valueOf(5)).'),
    coding(COL, 'The Canteen Queue', 'Easy',
           'A `LinkedList` is good at adding at one end and removing from the other, which is exactly what a queue does.\n\n'
           'Carry out `q` commands on a queue of names:\n\n- `JOIN name`: the person joins at the back\n'
           '- `SERVE`: the person at the front is served; print `Served: name`, or `Queue is empty` if nobody is waiting\n\n'
           'Finally print `Waiting: ` and the number of people still in the queue.',
           'Line 1: `q`. Next `q` lines: a command.', 'One line for every `SERVE`, then the count.',
           ['5\nJOIN Asha\nJOIN Ravi\nSERVE\nJOIN Meera\nSERVE', '1\nSERVE', '3\nJOIN A\nJOIN B\nJOIN C', '4\nJOIN A\nSERVE\nSERVE\nJOIN B',
            '6\nJOIN P\nJOIN Q\nJOIN R\nSERVE\nSERVE\nSERVE'],
           prog(r'''
        LinkedList<String> queue = new LinkedList<>();
        int q = sc.nextInt();
        for (int k = 0; k < q; k++) {
            if (sc.next().equals("JOIN")) {
                queue.addLast(sc.next());
            } else if (queue.isEmpty()) {
                System.out.println("Queue is empty");
            } else {
                System.out.println("Served: " + queue.removeFirst());
            }
        }
        System.out.println("Waiting: " + queue.size());'''),
           constraints='1 <= q <= 100'),
    coding(COL, 'Unique and Sorted', 'Easy',
           'A `TreeSet` keeps its elements sorted and never stores the same value twice.\n\nRead `n` integers. Print how many different '
           'values there are, and then the different values in increasing order on one line.',
           'Line 1: `n`. Line 2: `n` integers.', 'Line 1: the count. Line 2: the values separated by spaces.',
           ['7\n5 3 9 3 5 1 9', '1\n42', '4\n7 7 7 7', '5\n-1 -5 0 5 1', '6\n100 99 98 97 96 95'],
           prog(r'''
        int n = sc.nextInt();
        TreeSet<Integer> set = new TreeSet<>();
        for (int i = 0; i < n; i++) set.add(sc.nextInt());
        System.out.println(set.size());
        StringBuilder out = new StringBuilder();
        for (int v : set) {
            if (out.length() > 0) out.append(' ');
            out.append(v);
        }
        System.out.println(out);'''),
           constraints='1 <= n <= 1000'),
    coding(COL, 'Word Frequency', 'Medium',
           'Read a line of words separated by spaces. Count how many times each word occurs using a map from the word to its count, '
           'and print every word with its count in alphabetical order, as `word: count`. Treat capital and small letters as the same '
           '(convert to lower case).',
           'One line of words.', 'One line for each different word, in alphabetical order.',
           ['the cat and the hat and the bat', 'Java java JAVA', 'one', 'b a c b a b', 'to be or not to be'],
           prog(r'''
        TreeMap<String, Integer> count = new TreeMap<>();
        for (String word : sc.nextLine().toLowerCase().trim().split(" +")) {
            count.put(word, count.getOrDefault(word, 0) + 1);
        }
        for (Map.Entry<String, Integer> e : count.entrySet()) {
            System.out.println(e.getKey() + ": " + e.getValue());
        }'''),
           constraints='At most 200 words.', explanation='A TreeMap keeps its keys sorted. With a HashMap you would have to sort the keys yourself.'),
    coding(COL, 'Remove with an Iterator', 'Easy',
           'Read `n` integers into an `ArrayList`. Remove every even number using an `Iterator` and its `remove()` method, '
           'then print the list with `System.out.println(list)`.\n\n(Removing from a list inside a for-each loop over the same list '
           'throws `ConcurrentModificationException`. The iterator is the safe way.)',
           'Line 1: `n`. Line 2: `n` integers.', 'The list after the even numbers are removed.',
           ['6\n1 2 3 4 5 6', '3\n2 4 6', '4\n1 3 5 7', '5\n2 2 3 2 2', '1\n0', '6\n-2 -1 0 1 2 3'],
           prog(r'''
        int n = sc.nextInt();
        ArrayList<Integer> list = new ArrayList<>();
        for (int i = 0; i < n; i++) list.add(sc.nextInt());
        Iterator<Integer> it = list.iterator();
        while (it.hasNext()) {
            if (it.next() % 2 == 0) it.remove();
        }
        System.out.println(list);'''),
           constraints='1 <= n <= 1000'),
    coding(COL, 'Rank List', 'Hard',
           'To sort objects of your own class, the class must say how two objects compare. Create a class `Student` with `name` and `marks` '
           'that implements `Comparable<Student>`: higher marks come first, and students with equal marks are ordered by name alphabetically.\n\n'
           'Read `n` students, sort them with `Collections.sort`, and print the rank list as `rank. name marks` (ranks 1, 2, 3, ...).',
           'Line 1: `n`. Next `n` lines: a name (one word) and marks.', '`n` lines.',
           ['4\nRavi 80\nAsha 95\nMeera 80\nKiran 60', '1\nZoya 50', '3\nC 70\nB 70\nA 70', '5\nA 1\nB 2\nC 3\nD 4\nE 5', '2\nRavi 90\nAsha 90'],
           prog(r'''
        int n = sc.nextInt();
        ArrayList<Student> list = new ArrayList<>();
        for (int i = 0; i < n; i++) list.add(new Student(sc.next(), sc.nextInt()));
        Collections.sort(list);
        for (int i = 0; i < n; i++) {
            System.out.println((i + 1) + ". " + list.get(i).name + " " + list.get(i).marks);
        }''', classes=r'''
class Student implements Comparable<Student> {
    String name;
    int marks;

    Student(String name, int marks) {
        this.name = name;
        this.marks = marks;
    }

    @Override
    public int compareTo(Student other) {
        if (marks != other.marks) return other.marks - marks;
        return name.compareTo(other.name);
    }
}'''),
           constraints='1 <= n <= 100, 0 <= marks <= 100'),

    debug(COL, 'The Party List That Crashes When Someone Cancels', 'Medium',
          'The cultural committee keeps the guest list for the farewell party in an `ArrayList`. A guest who cancels is entered again with '
          'a minus sign: `-7` means "guest 7 is not coming", and all negative entries must be removed before printing.\n\n'
          'The moment the first guest cancelled, the program died with `ConcurrentModificationException`. The committee has now banned '
          'cancelling, which is not a real solution.\n\n**1 bug.** The list is being changed while something else is still walking through it.',
          'Line 1: `n`. Line 2: `n` integers.', 'The list without the negative numbers, printed with `System.out.println(list)`.',
          ['5\n3 -7 9 -2 4', '3\n1 2 3', '4\n-1 -2 -3 -4', '2\n-5 5', '6\n10 -10 20 -20 30 -30'],
          prog(r'''
        int n = sc.nextInt();
        ArrayList<Integer> guests = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            guests.add(sc.nextInt());
        }
        for (Integer g : guests) {
            if (g < 0) {
                guests.remove(g);
            }
        }
        System.out.println(guests);'''),
          prog(r'''
        int n = sc.nextInt();
        ArrayList<Integer> guests = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            guests.add(sc.nextInt());
        }
        Iterator<Integer> it = guests.iterator();
        while (it.hasNext()) {
            if (it.next() < 0) {
                it.remove();
            }
        }
        System.out.println(guests);'''),
          bugs=1, hints=['A for-each loop uses a hidden iterator. It notices when the list changes behind its back.',
                         'An Iterator has its own remove() method, which is safe to use while looping.'],
          constraints='1 <= n <= 100'),
    debug(COL, 'The Tea Stall Account Book', 'Medium',
          'Students buy tea on credit. Each line of input is a name and an amount; the same student appears many times. '
          'At the end of the month the stall owner wants each student\'s **total**, in alphabetical order.\n\n'
          'According to the program, Ravi, who drinks five cups a day, owes only 10 rupees: the price of his last cup. '
          'Ravi thinks the program is perfect and has asked that nobody touch it.\n\n**2 bugs.** One is about the amount; the other is '
          'about the order of the names.',
          'Line 1: `n`. Next `n` lines: a name (one word) and an amount.', 'One line for each student in alphabetical order: `name owes total`',
          ['5\nRavi 10\nAsha 15\nRavi 10\nZoya 20\nRavi 10', '1\nMeera 5', '4\nB 1\nA 2\nB 3\nA 4', '3\nZed 9\nYash 8\nXavier 7',
           '6\nRavi 10\nArjun 10\nRohan 10\nAmit 10\nRavi 5\nAmit 5'],
          prog(r'''
        int n = sc.nextInt();
        HashMap<String, Integer> owes = new HashMap<>();
        for (int i = 0; i < n; i++) {
            String name = sc.next();
            int amount = sc.nextInt();
            owes.put(name, amount);
        }
        for (String name : owes.keySet()) {
            System.out.println(name + " owes " + owes.get(name));
        }'''),
          prog(r'''
        int n = sc.nextInt();
        TreeMap<String, Integer> owes = new TreeMap<>();
        for (int i = 0; i < n; i++) {
            String name = sc.next();
            int amount = sc.nextInt();
            owes.put(name, owes.getOrDefault(name, 0) + amount);
        }
        for (String name : owes.keySet()) {
            System.out.println(name + " owes " + owes.get(name));
        }'''),
          bugs=2, hints=['put replaces the old value for a key. What should happen to the old amount?',
                         'A HashMap keeps its keys in no particular order. Which map keeps them sorted?'],
          constraints='1 <= n <= 200'),
    debug(COL, 'The Leaderboard That Is Upside Down', 'Medium',
          'The coding club puts up a leaderboard after every contest: highest score first, and when two people have the same score, '
          'alphabetical order by name.\n\nThis week the person with the **lowest** score was announced as the winner and gave a short '
          'speech. Ties were listed from Z to A. The real winner has not stopped complaining.\n\n**2 bugs**, both inside `compareTo`.',
          'Line 1: `n`. Next `n` lines: a name (one word) and a score.', '`n` lines: `name score`, best first.',
          ['4\nRavi 80\nAsha 95\nMeera 80\nKiran 60', '1\nZoya 50', '3\nC 70\nB 70\nA 70', '4\nA 1\nB 2\nC 3\nD 4'],
          prog(r'''
        int n = sc.nextInt();
        ArrayList<Player> board = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            board.add(new Player(sc.next(), sc.nextInt()));
        }
        Collections.sort(board);
        for (Player p : board) {
            System.out.println(p.name + " " + p.score);
        }''', classes=r'''
class Player implements Comparable<Player> {
    String name;
    int score;

    Player(String name, int score) {
        this.name = name;
        this.score = score;
    }

    @Override
    public int compareTo(Player other) {
        if (score != other.score) {
            return score - other.score;
        }
        return other.name.compareTo(name);
    }
}'''),
          prog(r'''
        int n = sc.nextInt();
        ArrayList<Player> board = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            board.add(new Player(sc.next(), sc.nextInt()));
        }
        Collections.sort(board);
        for (Player p : board) {
            System.out.println(p.name + " " + p.score);
        }''', classes=r'''
class Player implements Comparable<Player> {
    String name;
    int score;

    Player(String name, int score) {
        this.name = name;
        this.score = score;
    }

    @Override
    public int compareTo(Player other) {
        if (score != other.score) {
            return other.score - score;
        }
        return name.compareTo(other.name);
    }
}'''),
          bugs=2, hints=['compareTo returns a negative number when "this" should come first.',
                         'For the highest score to come first, which of the two scores must be subtracted from which?'],
          constraints='1 <= n <= 100, 0 <= score <= 1000'),
]

MCQS = [
    mcq(COL, 'Which collection keeps elements in the order they were added and allows duplicates?', ['ArrayList', 'HashSet', 'TreeSet', 'HashMap'], 0,
        'Lists are ordered and allow duplicates. Sets do not allow duplicates.'),
    mcq(COL, 'What does this code print?', ['2', '3', '1', 'Compilation error'], 0,
        'A set stores each value only once, so the second "A" is ignored.',
        snippet='HashSet<String> set = new HashSet<>();\nset.add("A");\nset.add("B");\nset.add("A");\nSystem.out.println(set.size());'),
    mcq(COL, 'What is special about a `TreeSet`?', ['It keeps its elements sorted', 'It allows duplicates', 'It keeps insertion order', 'It is the fastest set'], 0,
        'A TreeSet stores elements in sorted order (natural order or a Comparator).'),
    mcq(COL, 'What happens when `put` is called on a HashMap with a key that is already present?',
        ['The old value is replaced by the new one', 'A second entry with the same key is added', 'An exception is thrown', 'The call is ignored'], 0,
        'Keys are unique. put returns the previous value, if any.'),
    mcq(COL, 'What does `map.get(key)` return when the key is not in the map?', ['null', '0', 'An empty string', 'It throws an exception'], 0,
        'Use getOrDefault(key, value) or containsKey(key) to deal with missing keys.'),
    mcq(COL, 'Which declaration is correct?', ['ArrayList<Integer> list = new ArrayList<>();', 'ArrayList<int> list = new ArrayList<>();',
                                             'ArrayList list = new ArrayList<int>();', 'ArrayList<Integer> list = new ArrayList<int>();'], 0,
        'Collections hold objects, so the wrapper class Integer is used instead of the primitive int.'),
    mcq(COL, 'Which two methods does an `Iterator` use to walk through a collection?',
        ['hasNext() and next()', 'hasMore() and get()', 'size() and get()', 'first() and last()'], 0,
        'hasNext() tells whether an element remains; next() returns it and moves on. remove() deletes the last one returned.'),
    mcq(COL, 'When is a `LinkedList` a better choice than an `ArrayList`?',
        ['When elements are often added or removed at the beginning', 'When elements are often read by index', 'When memory must be saved',
         'When the elements must be sorted'], 0,
        'A LinkedList adds and removes at the ends without shifting elements; an ArrayList is faster at get(index).', difficulty='Medium'),
    mcq(COL, 'A class must be sortable with `Collections.sort(list)`. What must it do?',
        ['Implement Comparable and define compareTo', 'Extend Sortable', 'Override toString', 'Have a field called order'], 0,
        'compareTo defines the natural order. Alternatively a Comparator can be passed to sort.', difficulty='Medium'),
    mcq(COL, 'What does this code print?', ['[10, 30]', '[20, 30]', '[10, 20]', '[10, 20, 30]'], 0,
        'With an int argument, remove deletes the element at that index: index 1 holds 20.',
        snippet='ArrayList<Integer> list = new ArrayList<>();\nlist.add(10); list.add(20); list.add(30);\nlist.remove(1);\nSystem.out.println(list);',
        difficulty='Medium'),
    mcq(COL, 'Which interface is NOT a sub-interface of `Collection`?', ['Map', 'List', 'Set', 'Queue'], 0,
        'A Map stores key-value pairs and stands apart from the Collection hierarchy.', difficulty='Medium'),
    mcq(COL, 'What happens when an element is removed from an ArrayList inside a for-each loop over that list?',
        ['ConcurrentModificationException is usually thrown', 'The element is removed safely', 'The loop restarts', 'Compilation error'], 0,
        'Use the iterator\'s own remove() method, or removeIf, instead.', difficulty='Medium'),
]
