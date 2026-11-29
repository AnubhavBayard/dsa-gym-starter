#include <bits/stdc++.h>
using namespace std;

int main() {
    int n;
    cin >> n;
    vector<int> a(n);
    for (int i = 0; i < n; i++) cin >> a[i];
    int last;
    for (int i = 0; i < n; i++)
        if (a[i] % 2 == 0) last = i;
    cout << last << endl;
    return 0;
}
