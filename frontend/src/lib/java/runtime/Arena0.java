public class Arena0 {
    public static java.io.InputStream in;
    public static final java.io.PrintStream out = new arena.utl.Out(System.out), err = new arena.utl.Out(System.err);
    public static void main(String[] args) throws Exception {
        in = new java.io.ByteArrayInputStream(args[0].getBytes("UTF-8"));
        try {
            MainClass0.main(new String[0]);
        } catch (Throwable t) {
            out.flush();
            err.print("Exception in thread \"main\" ");
            t.printStackTrace();
            err.println("@@EXIT1");
        }
        out.flush();
        err.flush();
    }
}
