# Pull requests

Open pull requests in `tidalhq/react-native-pdf`, not upstream. Use `tw` by default.

Until mgui moves to 7.0.5, target `tw-7.0.3` for mgui fixes and port each fix to `tw` in a separate PR so the upgrade keeps it.

Specify the repository and base explicitly:

```sh
gh pr create --repo tidalhq/react-native-pdf --base tw-7.0.3  # mgui fix
gh pr create --repo tidalhq/react-native-pdf --base tw        # forward port or default
```
