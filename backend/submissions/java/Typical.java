import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.InputMismatchException;
import java.util.List;
import java.util.Map;
import java.util.Scanner;
import java.util.Set;

/**
 * Not a student program: it is run once while the site is being built, and uses the parts of Java
 * that student programs typically use. Java records what it had to load, and that record becomes
 * the pre-loaded startup file (see build.sh), so every student run starts faster.
 */
public class Typical {
    enum Day { MON, TUE }

    public static void main(String[] args) throws Exception {
        Scanner sc = new Scanner(System.in);
        int a = sc.nextInt();
        long b = sc.nextLong();
        double d = sc.nextDouble();
        float f = (float) d;
        String word = sc.next();
        sc.nextLine();
        String line = sc.hasNextLine() ? sc.nextLine() : "";
        boolean flag = sc.hasNextBoolean() && sc.nextBoolean();
        char c = word.charAt(0);

        System.out.println(a + b);
        System.out.println("Sum = " + (a + b) + ", d = " + d + ", f = " + f + ", c = " + c + ", flag = " + flag);
        System.out.print(a / 2 + " " + a % 2 + "\n");
        System.out.printf("%d %5.2f %s %c %b %08.3f %x%n", a, d, word, c, flag, d, a);
        System.out.println(String.format("%-10s|%10s|", word, line));
        System.out.println((int) d + " " + (double) a + " " + (char) (c + 1) + " " + (long) f + " " + (byte) a + " " + (short) a);
        System.out.println(Integer.parseInt("42") + Double.parseDouble("1.5") + Long.parseLong("7") + Float.parseFloat("2.5"));
        System.out.println(Integer.toBinaryString(a) + Integer.toHexString(a) + Integer.toOctalString(a) + String.valueOf(d)
                + Integer.valueOf(a) + Double.valueOf(d) + Character.getNumericValue('7') + Boolean.parseBoolean("true"));
        System.out.println(Integer.MAX_VALUE + " " + Long.MIN_VALUE + " " + Double.MAX_VALUE + " " + Character.isDigit(c)
                + Character.isLetter(c) + Character.toUpperCase(c) + Character.isWhitespace(c));
        System.out.println(Math.sqrt(d) + Math.pow(a, 2) + Math.abs(-a) + Math.max(a, 3) + Math.min(a, 3) + Math.round(d)
                + Math.floor(d) + Math.ceil(d) + Math.PI);

        String s = line.trim().toUpperCase().toLowerCase();
        System.out.println(s.length() + s.substring(0, Math.min(2, s.length())) + s.indexOf('o') + s.contains("wor") + s.equals(word)
                + s.equalsIgnoreCase(word) + s.compareTo(word) + s.replace('o', '0') + s.isEmpty() + s.concat("!") + s.startsWith("h"));
        System.out.println(Arrays.toString(s.split(" ")) + new String(s.toCharArray()) + String.join("-", "a", "b"));
        StringBuilder sb = new StringBuilder();
        sb.append(a).append(' ').append(d).append(word).insert(0, "x").reverse();
        System.out.println(sb.toString() + sb.length());

        int[] arr = {5, 3, 9, 1};
        Arrays.sort(arr);
        int[][] grid = new int[2][3];
        grid[1][2] = arr[0]++ + ++arr[1] - arr[2]-- - --arr[3];
        System.out.println(Arrays.toString(arr) + Arrays.deepToString(grid) + arr.length);
        for (int x : arr) {
            System.out.print(x + " ");
        }
        System.out.println();

        List<Integer> list = new ArrayList<>();
        list.add(a);
        list.add(3);
        Collections.sort(list);
        Map<String, Integer> map = new HashMap<>();
        map.put(word, a);
        Set<String> set = new HashSet<>(Arrays.asList("x", "y"));
        System.out.println(list + " " + map + " " + set + " " + list.size() + map.get(word) + set.contains("x"));
        for (Map.Entry<String, Integer> e : map.entrySet()) {
            System.out.println(e.getKey() + "=" + e.getValue());
        }

        switch (word) {
            case "hello": System.out.println("hi"); break;
            default: System.out.println("other");
        }
        System.out.println(Day.valueOf("MON") + " " + Day.values().length + " " + Day.TUE.ordinal());

        try {
            System.out.println(arr[10]);
        } catch (ArrayIndexOutOfBoundsException e) {
            System.out.println("Caught " + e.getMessage());
        }
        try {
            System.out.println(a / (a - a));
        } catch (ArithmeticException e) {
            System.out.println("Caught " + e);
        }
        try {
            Integer.parseInt("abc");
        } catch (NumberFormatException e) {
            System.out.println("Caught " + e.getMessage());
        }
        try {
            new Scanner("abc").nextInt();
        } catch (InputMismatchException e) {
            System.out.println("Caught input mismatch");
        }
        try {
            Object o = null;
            o.toString();
        } catch (NullPointerException e) {
            StackTraceElement[] trace = e.getStackTrace();
            System.err.println(e + " at " + trace[0]);
        }
        try {
            throw new IllegalStateException("boom");
        } catch (RuntimeException e) {
            e.printStackTrace();
        }

        BufferedReader reader = new BufferedReader(new InputStreamReader(System.in));
        String rest = reader.readLine();
        System.out.println(rest == null ? "end" : rest);
        sc.close();
    }
}
