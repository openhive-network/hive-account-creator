# Hive Account Creation Microservices
This service provides a method to create new Hive accounts, allowing new users to self-register anonymously and without needing to pay a fee. _The network fee is covered by the API operator via configured creator account(s)._

A basic frontend example, as seen at https://join.hive.io, is included.

## Usage Example

1. At first launch of the API, the configured number of unique one-time-use tokens is pre-generated
2. Operator distributes tokens to users (in digital or physical form)
3. User is directed to a signup front-end (sample included) and uses their token to create a new account
4. The token is marked used and will not allow any further registrations to be made with it

## Deployment

### Docker
A `Dockerfile` is provided for simple deployment in a docker environment.
For a complete deployment with a reverse proxy and SSL, see `docker-compose.yml`.

### Standalone Express Server
Otherwise, run as a standalone express server with or without a reverse proxy. A reverse proxy is recommended for SSL offloading and additional control over incoming requests.

## Future opportunities
- This application currently uses the `claim_account_operation`, it could be extended to work with `account_create_operation`
- Allow for using a rotation of creator / signing accounts

## API Reference

### /signup/check
```
{
  "token":"validtoken",
  "account":"accountname"
}
```
Returns
```
{
  "result": bool,
  "errorMsg": string (if name validation error)
}
```

### /signup/confirm
```
{
  "token":"validtoken",
  "account":"accountname"
}
```
Returns
```
{
  "result": bool,
  "creds": {
    password: string,
    owner: string,
    active: string,
    posting: string,
    memo: string
  }
}
```
