import Foundation

/// Is a contest rated: true, false or nil (the platform's list does not say). The same rules as the laptop's
/// app/shared/contests.ts and Android's Rated.java: change all three together. phone/test/RatedCheck.swift runs it.
enum Rated {
    private static func has(_ name: String, _ pattern: String) -> Bool {
        name.range(of: pattern, options: [.regularExpression, .caseInsensitive]) != nil
    }

    /// hackerrank: the list's own `rated` field (a Bool, or anything else for "does not say")
    static func of(_ platform: String, _ name: String, hackerrank: Bool?) -> Bool? {
        switch platform {
        case "codeforces":
            // a round for Div. 1 alone is rated, but not for everyone: unknown (the list does not know the division)
            if has(name, "unrated") { return false }
            if has(name, "div\\. ?1") && !has(name, "div\\. ?[2-4]") { return nil }
            return has(name, "div\\.|\\brated|educational|global round") ? true : nil
        case "leetcode":
            return true // Weekly and Biweekly are both rated
        case "codechef":
            if has(name, "unrated") { return false }
            return has(name, "\\brated|starters") ? true : nil
        case "hackerrank":
            return hackerrank
        default:
            return nil
        }
    }
}
