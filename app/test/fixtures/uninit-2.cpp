#include <bits/stdc++.h>
using namespace std;

int main() {
    int n;
    cin >> n;
    set<int> seen;
    int dup;
    for (int i = 0; i < n; i++) {
        int x;
        cin >> x;
        if (seen.count(x)) dup = x;
        seen.insert(x);
    }
    cout << dup << endl;
    return 0;
}
