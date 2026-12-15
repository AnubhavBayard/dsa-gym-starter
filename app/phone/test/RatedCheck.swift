// Self-check of ios/App/App/Rated.swift, the cases of RatedCheck.java. On a Mac, from phone/:
//   swiftc ios/App/App/Rated.swift test/RatedCheck.swift -o <new scratch dir>/rated && <that dir>/rated
import Foundation

@main
struct RatedCheck {
    static func main() {
        let cases: [(String, String, Bool?, Bool?)] = [
            ("codeforces", "Codeforces Round 9 (Div. 2)", nil, true),
            ("codeforces", "Finals (Unrated, Online Mirror)", nil, false),
            ("codeforces", "Kotlin Heroes", nil, nil),
            ("codeforces", "Round 10 (Div. 1)", nil, nil),
            ("codeforces", "Round 11 (Div. 1 + Div. 2)", nil, true),
            ("codeforces", "Educational Codeforces Round 170 (Rated for Div. 2)", nil, true),
            ("codeforces", "Codeforces Global Round 28", nil, true),
            ("leetcode", "Weekly Contest 1", nil, true),
            ("codechef", "Starters 1 (Rated till 5 stars)", nil, true),
            ("codechef", "Fun Cup", nil, nil),
            ("codechef", "Starters 2 (Unrated)", nil, false),
            ("hackerrank", "Hack", false, false),
            ("hackerrank", "Hack", true, true),
            ("hackerrank", "Hack", nil, nil),
            ("somewhere", "Rated Round", nil, nil),
        ]
        var failed = 0
        for (platform, name, hr, want) in cases {
            let got = Rated.of(platform, name, hackerrank: hr)
            if got != want { failed += 1 }
            print("\(got == want ? "PASS" : "FAIL") \(platform) \"\(name)\" -> \(String(describing: got))")
        }
        print(failed == 0 ? "all checks passed" : "\(failed) check(s) FAILED")
        exit(failed == 0 ? 0 : 1)
    }
}
