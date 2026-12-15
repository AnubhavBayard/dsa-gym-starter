package com.dsagym.phone;

/**
 * Self-check of Rated.java, cases from test/contests.test.ts. Run from phone/:
 *   javac -d <new scratch dir> android/app/src/main/java/com/dsagym/phone/Rated.java test/RatedCheck.java
 *   java -cp <that dir> com.dsagym.phone.RatedCheck
 */
public class RatedCheck {
    private static int failed = 0;

    private static void is(String platform, String name, Object hr, Boolean want) {
        Boolean got = Rated.of(platform, name, hr);
        boolean ok = want == null ? got == null : want.equals(got);
        if (!ok) failed++;
        System.out.println((ok ? "PASS " : "FAIL ") + platform + " \"" + name + "\" " + hr + " -> " + got + (ok ? "" : " (want " + want + ")"));
    }

    public static void main(String[] args) {
        is("codeforces", "Codeforces Round 9 (Div. 2)", null, true);
        is("codeforces", "Finals (Unrated, Online Mirror)", null, false);
        is("codeforces", "Kotlin Heroes", null, null);
        is("codeforces", "Round 10 (Div. 1)", null, null);
        is("codeforces", "Round 11 (Div. 1 + Div. 2)", null, true);
        is("codeforces", "Educational Codeforces Round 170 (Rated for Div. 2)", null, true);
        is("codeforces", "Codeforces Global Round 28", null, true);
        is("leetcode", "Weekly Contest 1", null, true);
        is("codechef", "Starters 1 (Rated till 5 stars)", null, true);
        is("codechef", "Fun Cup", null, null);
        is("codechef", "Starters 2 (Unrated)", null, false);
        is("hackerrank", "Hack", false, false);
        is("hackerrank", "Hack", true, true);
        is("hackerrank", "Hack", "yes", null);
        is("hackerrank", "Hack", null, null);
        is("somewhere", "Rated Round", null, null);
        System.out.println(failed == 0 ? "all checks passed" : failed + " check(s) FAILED");
        System.exit(failed == 0 ? 0 : 1);
    }
}
