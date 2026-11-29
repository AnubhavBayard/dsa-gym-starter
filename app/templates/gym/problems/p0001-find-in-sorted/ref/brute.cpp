// Obviously-correct slow solution, used to cross-check the reference on small tests.
#include <bits/stdc++.h>
using namespace std;

int main() {
    int n, q;
    cin >> n >> q;
    vector<int> arr(n);
    for (int i = 0; i < n; i++) {
        cin >> arr[i];
    }
    while (q--) {
        int x;
        cin >> x;
        int ans = -1;
        for (int i = 0; i < n; i++) {
            if (arr[i] == x) {
                ans = i;
                break;
            }
        }
        cout << ans << "\n";
    }
    return 0;
}
