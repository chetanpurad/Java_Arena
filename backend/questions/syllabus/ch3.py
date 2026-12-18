"""Chapter 3: strings, the string constant pool, StringBuffer and StringBuilder."""
from .base import coding, debug, mcq, prog

STR = 'Strings'

PROBLEMS = [
    coding(STR, 'Vowels and Consonants', 'Easy',
           'Read a line of text and count its vowels (`a e i o u`, in capital or small letters) and its consonants (all other letters). '
           'Digits, spaces and punctuation are not counted.',
           'One line of text.', 'Line 1: `Vowels: ` and the count. Line 2: `Consonants: ` and the count.',
           ['Hello World', 'AEIOU', 'rhythm', 'Java 21 is fun!', 'a', '12345 !!!', 'The Quick Brown Fox'],
           prog(r'''
        String s = sc.hasNextLine() ? sc.nextLine().toLowerCase() : "";
        int vowels = 0, consonants = 0;
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c >= 'a' && c <= 'z') {
                if ("aeiou".indexOf(c) >= 0) vowels++;
                else consonants++;
            }
        }
        System.out.println("Vowels: " + vowels);
        System.out.println("Consonants: " + consonants);'''),
           constraints='The line has at most 1000 characters.', explanation='e, o, o are vowels; H, l, l, W, r, l, d are consonants.'),
    coding(STR, 'Reverse Every Word', 'Medium',
           'Read a line of words separated by single spaces. Reverse the letters of each word but keep the words in the same order. '
           'Use `StringBuilder` and its `reverse()` method.',
           'One line of words.', 'The line with every word reversed.',
           ['hello world', 'Java', 'a b c', 'StringBuilder is mutable', 'madam level noon', 'ab cd ef gh'],
           prog(r'''
        String[] words = sc.nextLine().split(" ");
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < words.length; i++) {
            if (i > 0) out.append(' ');
            out.append(new StringBuilder(words[i]).reverse());
        }
        System.out.println(out);'''),
           constraints='At most 100 words.'),
    coding(STR, 'Same, Nearly Same or Different', 'Easy',
           'Read two words. Print:\n\n- `Same` if they are exactly equal\n- `Same ignoring case` if they differ only in capital and small letters\n'
           '- `Different` otherwise\n\nCompare the *contents* of the strings with `equals` and `equalsIgnoreCase`. '
           'The `==` operator compares references, not contents.',
           'Two words.', 'One of the three answers.',
           ['Java java', 'Java Java', 'Java Python', 'a A', 'abc abd', 'HELLO hello', 'x x'],
           prog(r'''
        String a = sc.next(), b = sc.next();
        if (a.equals(b)) System.out.println("Same");
        else if (a.equalsIgnoreCase(b)) System.out.println("Same ignoring case");
        else System.out.println("Different");'''),
           ),
    coding(STR, 'StringBuffer Editor', 'Medium',
           'A `StringBuffer` can be changed after it is created. Read a starting word, then `q` commands, and apply each to one `StringBuffer`:\n\n'
           '- `APPEND text`: add `text` at the end\n- `INSERT index text`: insert `text` at position `index`\n'
           '- `DELETE start end`: remove the characters from `start` up to but not including `end`\n- `REVERSE`: reverse the whole text\n\n'
           'Print the final text.',
           'Line 1: the starting word. Line 2: `q`. Next `q` lines: a command. All indexes are valid.', 'The final text.',
           ['Java\n3\nAPPEND Arena\nINSERT 4 _\nREVERSE', 'abc\n0', 'hello\n2\nDELETE 0 2\nAPPEND !', 'x\n4\nAPPEND y\nAPPEND z\nREVERSE\nINSERT 0 w',
            'abcdef\n3\nDELETE 1 5\nREVERSE\nREVERSE', 'code\n2\nINSERT 2 --\nDELETE 0 1'],
           prog(r'''
        StringBuffer text = new StringBuffer(sc.next());
        int q = sc.nextInt();
        for (int i = 0; i < q; i++) {
            String cmd = sc.next();
            if (cmd.equals("APPEND")) text.append(sc.next());
            else if (cmd.equals("INSERT")) text.insert(sc.nextInt(), sc.next());
            else if (cmd.equals("DELETE")) text.delete(sc.nextInt(), sc.nextInt());
            else text.reverse();
        }
        System.out.println(text);'''),
           constraints='0 <= q <= 50', explanation='Java -> JavaArena -> Java_Arena -> anerA_avaJ'),
    coding(STR, 'Anagram Check', 'Medium',
           'Two words are anagrams if one can be made by rearranging the letters of the other, ignoring capital and small letters. '
           'Read two words and print `Anagram` or `Not anagram`.\n\nOne way: convert each word to a `char[]`, sort both arrays and compare them.',
           'Two words.', '`Anagram` or `Not anagram`.',
           ['listen silent', 'Java Avaj', 'hello world', 'a a', 'abc abcc', 'Triangle Integral', 'ab ba', 'aab abb'],
           prog(r'''
        char[] a = sc.next().toLowerCase().toCharArray();
        char[] b = sc.next().toLowerCase().toCharArray();
        Arrays.sort(a);
        Arrays.sort(b);
        System.out.println(Arrays.equals(a, b) ? "Anagram" : "Not anagram");'''),
           constraints='Each word has at most 100 letters.'),

    debug(STR, 'The Wi-Fi That Rejects the Right Password', 'Easy',
          'The hostel Wi-Fi login reads the stored password and then what the student typed. If they match it says `Welcome`, '
          'otherwise `Access denied`.\n\nSince Monday it says `Access denied` to everyone, including students typing the right password '
          'very slowly, with one finger, while saying each letter aloud.\n\nThe warden blames the students. **1 bug.**',
          'Two words: the stored password and the typed password.', '`Welcome` or `Access denied`.',
          ['java@123 java@123', 'java@123 Java@123', 'abc abc', 'abc abd', 'x x', 'pass password'],
          prog(r'''
        String stored = sc.next();
        String typed = sc.next();
        if (stored == typed) {
            System.out.println("Welcome");
        } else {
            System.out.println("Access denied");
        }'''),
          prog(r'''
        String stored = sc.next();
        String typed = sc.next();
        if (stored.equals(typed)) {
            System.out.println("Welcome");
        } else {
            System.out.println("Access denied");
        }'''),
          bugs=1, hints=['Two different String objects can contain the same letters.',
                         '== asks "is this the same object?". Which method asks "are the contents the same?"']),
    debug(STR, 'The Name Tag That Would Not Change', 'Easy',
          'For the tech fest, every name tag must be printed in capital letters, with no spaces at the ends and with `_` in place of '
          'each space in between. So `  asha rao ` must become `ASHA_RAO`.\n\nThe program calls all the right methods. '
          'The printer prints `  asha rao `, exactly as typed, as if nothing happened. Because nothing did happen.\n\n'
          '**3 bugs**, and all three are the same mistake. Remember what "immutable" means.',
          'One line: the name, possibly with spaces around it.', 'The name tag.',
          ['  asha rao ', 'ravi', ' Meera K Nair', 'zoya khan  ', 'A B'],
          prog(r'''
        String name = sc.nextLine();
        name.trim();
        name.toUpperCase();
        name.replace(' ', '_');
        System.out.println(name);'''),
          prog(r'''
        String name = sc.nextLine();
        name = name.trim();
        name = name.toUpperCase();
        name = name.replace(' ', '_');
        System.out.println(name);'''),
          bugs=3, hints=['String methods never change the string. They return a new one.', 'What happens to a returned value that is not stored anywhere?']),
    debug(STR, 'The Palindrome Checker That Crashes', 'Medium',
          'A palindrome reads the same forwards and backwards, like `madam`. This checker compares the first letter with the last, '
          'the second with the second-last, and so on.\n\nType `madam` and it does not answer. It crashes with '
          '`StringIndexOutOfBoundsException`. The student who wrote it says, "It worked in my head."\n\n**2 bugs.** Fix both.',
          'One word.', '`Palindrome` or `Not a palindrome`.',
          ['madam', 'hello', 'a', 'noon', 'ab', 'racecar', 'abca', 'abcba'],
          prog(r'''
        String word = sc.next();
        int n = word.length();
        boolean same = true;
        for (int i = 0; i <= n; i++) {
            if (word.charAt(i) != word.charAt(n - i)) {
                same = false;
            }
        }
        System.out.println(same ? "Palindrome" : "Not a palindrome");'''),
          prog(r'''
        String word = sc.next();
        int n = word.length();
        boolean same = true;
        for (int i = 0; i < n; i++) {
            if (word.charAt(i) != word.charAt(n - 1 - i)) {
                same = false;
            }
        }
        System.out.println(same ? "Palindrome" : "Not a palindrome");'''),
          bugs=2, hints=['A word of length 5 has the positions 0 to 4.', 'For i = 0, which position is the last letter?'],
          constraints='The word has 1 to 100 letters.'),
]

MCQS = [
    mcq(STR, 'What does it mean that a `String` is immutable?',
        ['Its contents cannot be changed after it is created', 'It cannot be assigned to another variable', 'It cannot be passed to a method',
         'It cannot be longer than 255 characters'], 0,
        'Methods such as toUpperCase() return a new String; the original stays the same.'),
    mcq(STR, 'What does this code print?', ['true false', 'true true', 'false false', 'false true'], 0,
        'The two literals share one object in the string constant pool. `new String` always creates a separate object.',
        snippet='String a = "java";\nString b = "java";\nString c = new String("java");\nSystem.out.println((a == b) + " " + (a == c));',
        difficulty='Medium'),
    mcq(STR, 'What does this code print?', ['java', 'JAVA', 'Java', 'Compilation error'], 0,
        'toUpperCase() returns a new string, which is thrown away here. s itself is unchanged.',
        snippet='String s = "java";\ns.toUpperCase();\nSystem.out.println(s);'),
    mcq(STR, 'What is the main difference between `StringBuffer` and `StringBuilder`?',
        ['StringBuffer is synchronized (thread-safe); StringBuilder is not and is faster', 'StringBuilder is immutable; StringBuffer is mutable',
         'StringBuffer can only hold numbers', 'There is no difference'], 0,
        'Both are mutable. StringBuffer methods are synchronized; StringBuilder is preferred in single-threaded code.'),
    mcq(STR, 'What does this code print?', ['avaJ!', 'Java!', '!avaJ', 'Java'], 0,
        'A StringBuilder is changed in place: reverse gives "avaJ", then "!" is appended.',
        snippet='StringBuilder sb = new StringBuilder("Java");\nsb.reverse().append("!");\nSystem.out.println(sb);'),
    mcq(STR, 'What is the result of `"JavaArena".substring(4, 7)`?', ['"Are"', '"Aren"', '"aAr"', '"Arena"'], 0,
        'substring(begin, end) takes positions begin to end - 1: positions 4, 5 and 6.'),
    mcq(STR, 'Which expression gives the number of characters in the String `s`?', ['s.length()', 's.length', 's.size()', 'length(s)'], 0,
        'For a String, length() is a method. For an array, length is a field.'),
    mcq(STR, 'What happens when this code runs?', ['StringIndexOutOfBoundsException', 'It prints a', 'It prints a space', 'Compilation error'], 0,
        'Valid positions are 0 to 3. Position 4 does not exist.', snippet='String s = "Java";\nSystem.out.println(s.charAt(4));'),
    mcq(STR, 'Why is `StringBuilder` better than `+` for joining text inside a long loop?',
        ['Each + creates a new String object; StringBuilder changes one object', 'The + operator does not work inside loops',
         'StringBuilder uses the string constant pool', 'Strings cannot be longer than 100 characters'], 0,
        'Because Strings are immutable, repeated concatenation creates many temporary objects.', difficulty='Medium'),
    mcq(STR, 'Which of these compare the contents of two strings `a` and `b`?', ['a.equals(b)', 'a.compareTo(b) == 0', 'a == b', 'a = b'], [0, 1],
        'equals and compareTo look at the characters. == compares references and = is assignment.', difficulty='Medium'),
]
