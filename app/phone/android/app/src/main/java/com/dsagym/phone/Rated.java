package com.dsagym.phone;

import java.util.regex.Pattern;

/**
 * Is a contest rated: TRUE, FALSE or null (the platform's list does not say). The same rules as the laptop's
 * app/shared/contests.ts (its parsers' `rated`): change both together. No Android here, so phone/test/RatedCheck.java
 * runs it with plain javac + java.
 */
final class Rated {

    private static final int I = Pattern.CASE_INSENSITIVE;
    private static final Pattern UNRATED = Pattern.compile("unrated", I);
    private static final Pattern DIV1 = Pattern.compile("div\\. ?1", I);
    private static final Pattern DIV2_4 = Pattern.compile("div\\. ?[2-4]", I);
    private static final Pattern CF_RATED = Pattern.compile("div\\.|\\brated|educational|global round", I);
    private static final Pattern CC_RATED = Pattern.compile("\\brated|starters", I);

    private Rated() {}

    /** hackerrank: the list's own `rated` field (a Boolean, or anything else for "does not say") */
    static Boolean of(String platform, String name, Object hackerrankRated) {
        switch (platform) {
            case "codeforces":
                // a round for Div. 1 alone is rated, but not for him: unknown (the list does not know his division)
                if (UNRATED.matcher(name).find()) return false;
                if (DIV1.matcher(name).find() && !DIV2_4.matcher(name).find()) return null;
                return CF_RATED.matcher(name).find() ? Boolean.TRUE : null;
            case "leetcode":
                return true; // Weekly and Biweekly are both rated
            case "codechef":
                if (UNRATED.matcher(name).find()) return false;
                return CC_RATED.matcher(name).find() ? Boolean.TRUE : null;
            case "hackerrank":
                return hackerrankRated instanceof Boolean ? (Boolean) hackerrankRated : null;
            default:
                return null;
        }
    }
}
