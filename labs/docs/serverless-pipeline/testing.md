# How to test the Serverless Pipeline lab

You need a GitHub account with free Codespaces hours left this month. Nothing to
install, and no AWS account. Trying challenge 1 takes about 5 minutes.

## 1. Open the lab

Before the lab is merged, open it from the contributor's branch:

<https://codespaces.new/ben-levi/flipthescript-labs/tree/claude/admiring-turing-0abuku?devcontainer_path=.devcontainer/serverless-pipeline/devcontainer.json>

Check that the configuration is **FlipTheScript Labs · Serverless Pipeline**, then
click **Create codespace**.

After the merge, use the button on the lab page of the site:

![The lab page on the site](./0-lab-page.png)

## 2. Wait for 100%

VS Code opens in the browser. The terminal lists the challenges and shows a
progress bar while Floci starts. The whole start usually takes a minute or two.

![Progress bar in the terminal](./1-progress-bar.png)

If you see no text, open a new terminal and run `lab welcome`. To check the
environment, run `lab doctor`.

## 3. See a check fail

```sh
lab show
lab check
```

`lab show` opens the instructions. `lab check` fails, because the bucket doesn't
exist yet:

![A failed check](./2-check-fails.png)

## 4. Solve challenge 1

```sh
aws s3api create-bucket --bucket orders-inbox
```

```sh
aws s3api put-bucket-versioning --bucket orders-inbox --versioning-configuration Status=Enabled
```

```sh
lab check
```

The check passes and challenge 2 opens:

![A passed check](./3-check-passes.png)

## 5. Optional: the whole pipeline

Continue with `lab show`, `lab hint` and `lab check`. Challenge 5 sends a real
order through S3, SQS, Lambda and DynamoDB:

![Challenge 5 passed](./4-lambda-pipeline.png)

## 6. Clean up

Delete the codespace at <https://github.com/codespaces> so it doesn't use up your
free hours.

## If something fails

Send the output of `lab doctor`, a screenshot, and the browser name. If VS Code
doesn't load at all, try a normal (not private) window with ad blockers off.

_The photos were taken in VS Code for the web on a Linux VM, so colors and layout
can differ a little in Codespaces._
