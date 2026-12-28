FROM mcr.microsoft.com/devcontainers/python:1-3.12-bookworm

# The base image ships a Yarn apt source whose signing key has expired, which
# makes `apt-get update` (run by the docker-in-docker feature) fail.
RUN rm -f /etc/apt/sources.list.d/yarn*.list

RUN pip install --no-cache-dir --disable-pip-version-check "boto3>=1.35" "python-bidi>=0.6,<0.7"
